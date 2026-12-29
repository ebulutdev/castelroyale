// Kule İttifakı — Sunucu Otoriteli A* Navigasyon Izgarası (NavGrid)
// • Tüm duvarlar (dost ve düşman), binalar, kurt inleri, 3B dağlar, donmamış göller ve nehirler etrafından en kısa yolu bulur.
// • Dost ordular kendi duvarlarının içinden hayalet gibi geçmez; açık boşluklardan / kapılardan yürür.
// • Kış mevsiminde (lakesFrozen = true) donmuş göller ve nehirler geçilebilir buz köprülerine dönüşür.
// • Köprüler (edge.kind === 'bridge') nehirler üstünde her mevsim açık geçit sağlar.
// • Line-of-Sight (String Pulling) yumuşatmasıyla zikzak yapmadan akıcı doğal rota üretir.

const fs = require('fs');
const path = require('path');
const AutoGate = require('./auto_gate');

const CELL = 10; // 10 mantıksal birim (~50 dünya px): 1-hücre duvar geçidi bile net açık kalır!
const SQRT2 = Math.SQRT2;
const L_TO_M = 5.0 / (48 * Math.SQRT2);

// Statik arazi bayrakları
const FLAG_OCEAN = 1;
const FLAG_MOUNTAIN = 2;
const FLAG_LAKE = 4;
const FLAG_RIVER = 8;
const FLAG_BRIDGE = 16;

// Dinamik yapı/duvar bayrakları
const SFLAG_SOLID = 1;
const SFLAG_WOOD_WALL = 2;
const SFLAG_STONE_WALL = 4;
const SFLAG_GATE = 8;            // otomatik kapı (auto_gate.js): WOOD ya da STONE ile birlikte, wallTeam sahibine açık
const SFLAG_SHUT = 16;           // kapısı olan hattın düz duvarı: sahibi kapıyı kullanır

// 8 yön (dx, dy, adım maliyeti)
const DIRS = [
  [1, 0, 1.0], [-1, 0, 1.0], [0, 1, 1.0], [0, -1, 1.0],
  [1, 1, SQRT2], [1, -1, SQRT2], [-1, 1, SQRT2], [-1, -1, SQRT2],
];
const DIR_X = Int8Array.from(DIRS, (d) => d[0]), DIR_Y = Int8Array.from(DIRS, (d) => d[1]), DIR_LEN = Float64Array.from(DIRS, (d) => d[2]);

const FIELDS = 4;              // aynı anda saklanan yol alanı
const FIELD_FROM = 1500;       // bu kadar hücre açtıran hedef sonraki askerler için ortak alana alınır
// Bölge cezası (hücre başına): 1 düşman, 2 sahipsiz, 3 çıkılan ya da varılan düşman bölgesi (en kısa yerinden geçilsin)
const AVOID_COST = [0, 20, 0.6, 2];
const sameMask = (a, b) => { if (!a || !b) return !a && !b; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };

// Blender engel dosyaları: 8 kişilik harita (seed 254052) mevcut adıyla `terrain_obstacles_254052.json`;
// diğer haritalar `terrain_obstacles_<mapId>_<seed>.json` (aynı seed farklı oyuncu sayısında farklı kıta üretir).
const _obstacleCache = new Map(); // dosya adı -> { mountains, grid }
function _obstacleFileName(seed, mapId = 'm8') {
  return !mapId || mapId === 'm8' ? `terrain_obstacles_${Number(seed)}.json` : `terrain_obstacles_${mapId}_${Number(seed)}.json`;
}
function _readObstacleFile(seed, mapId) {
  const p = path.join(__dirname, _obstacleFileName(seed, mapId));
  try {
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {}
  return null;
}
function _obstacleEntry(seed, mapId) {
  const key = _obstacleFileName(seed, mapId);
  if (_obstacleCache.has(key)) return _obstacleCache.get(key);
  const raw = _readObstacleFile(seed, mapId);
  let entry = null;
  if (raw) {
    entry = { mountains: Array.isArray(raw.mountains) ? raw.mountains : [], grid: null };
    const g = raw.grid;
    if (g && g.encoding === 'base64-packbits-rowmajor' && Number(g.cell) === CELL) {
      const unpack = (b64) => {
        const bytes = Buffer.from(b64, 'base64');
        const out = new Uint8Array(g.cols * g.rows);
        for (let i = 0; i < out.length; i++) out[i] = (bytes[i >> 3] >> (7 - (i & 7))) & 1;
        return out;
      };
      entry.grid = { cols: g.cols, rows: g.rows, mountain: unpack(g.mountain), lake: unpack(g.lake), raw: g };
    }
  }
  if (!entry) {
    // Çökme yok: Voronoi kenarlarından türetilen dağ/göl yedeğiyle çalışılır (render ile birebir örtüşmez)
    console.warn(`[navgrid] ${key} bulunamadı; Blender engel ızgarası yerine yedek (Voronoi) engeller kullanılıyor.`);
  }
  _obstacleCache.set(key, entry);
  return entry;
}
function loadObstaclesForSeed(seed, mapId = 'm8') {
  const e = _obstacleEntry(seed, mapId);
  return e ? e.mountains : null;
}

/** Blender'ın (art/world/continent.py) ürettiği piksel-doğru dağ/göl ızgarası (render'da dağ görünen her hücre) */
function loadTerrainGridForSeed(seed, mapId = 'm8') {
  const e = _obstacleEntry(seed, mapId);
  return e ? e.grid : null;
}

function pointSegDist2(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  if (l2 < 1e-6) return (px - ax) ** 2 + (py - ay) ** 2;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  const cx = ax + t * dx, cy = ay + t * dy;
  return (px - cx) ** 2 + (py - cy) ** 2;
}

class NavGrid {
  constructor(continent, zoneAtLogicalFn) {
    this.continent = continent;
    this.zoneAtLogical = zoneAtLogicalFn;
    this.w = continent.worldW;
    this.h = continent.worldH;
    this.cols = Math.ceil(this.w / CELL);
    this.rows = Math.ceil(this.h / CELL);
    this.size = this.cols * this.rows;

    this.terrain = new Uint8Array(this.size);
    this.cellZone = new Int16Array(this.size);
    this.cellZone.fill(-1);
    this.staticClearance = new Uint8Array(this.size); // Dağ/su 1-hücre kenar yumuşak maliyeti
    this.staticDist = new Uint8Array(this.size);      // En yakın statik engele Chebyshev hücre mesafesi (0 = engel, 8 = açık ova)
    this.dyn = new Uint8Array(this.size);
    this.dynClearance = new Uint8Array(this.size);    // Katı bina 1-hücre kenar yumuşak maliyeti
    this.wallTeam = new Uint16Array(this.size); // 0 = yok, >=1 = takım kimlik indeksi
    this.gateIds = new Set();                   // kapı olan savunmaların kimlikleri
    this._soft = new Uint16Array(this.size);    // hücredeki en yakın savunmanın sırası + 1
    this._softD = new Float32Array(this.size);
    this._hard = new Uint8Array(this.size);     // kışla, karakol, kale, in: kapı açılamaz
    this.teamIds = new Map();
    this.nextTeamIdx = 1;
    this.structDirty = true;
    this.zoneN = (continent.zones || []).length;
    this._links = [null, null];  // zoneLinks: yazın ve göller donmuşken

    // A* tekrar kullanılabilir tip dizileri (sıfır çöp toplama!)
    this._gScore = new Float32Array(this.size);
    this._parent = new Int32Array(this.size);
    this._closed = new Uint32Array(this.size);
    this._visited = new Uint32Array(this.size);
    this._stamp = 1;
    // Aynı hücre birden çok kez kuyruğa girebilir: yığın ızgaradan büyük olabilir
    this._heapNodes = new Int32Array(this.size * 4);
    this._heapF = new Float32Array(this.size * 4);
    this._costGrids = new Map(); // _costGrid önbelleği
    this.work = 0;               // açılan A* hücresi (tik bütçesi: blitz.js → PATH_WORK_PER_TICK)
    this.dynVersion = 0;         // yapı/duvar katmanı her değişiminde artar
    this._fields = [];           // pahalı hedeflerin paylaşılan yol alanları (_field)
    this._fieldUse = 0;

    this.mountains = [];
    this.lakes = [];
    this.bridges = [];

    this._bakeStaticTerrain();
  }

  _teamIdx(teamId) {
    if (!teamId) return 0;
    let idx = this.teamIds.get(teamId);
    if (!idx) {
      idx = this.nextTeamIdx++;
      this.teamIds.set(teamId, idx);
    }
    return idx;
  }

  toCell(wx, wy) {
    const cx = Math.max(0, Math.min(this.cols - 1, Math.floor(wx / CELL)));
    const cy = Math.max(0, Math.min(this.rows - 1, Math.floor(wy / CELL)));
    return { cx, cy, idx: cy * this.cols + cx };
  }

  cellCenter(cx, cy) {
    return { wx: (cx + 0.5) * CELL, wy: (cy + 0.5) * CELL };
  }

  _bakeStaticTerrain() {
    const cont = this.continent;
    const zones = cont.zones || [];
    const edges = cont.edges || [];

    // 1) Göller (continent.py ile birebir organik göl havzası!)
    this.lakes = zones.filter((z) => z.biome === 'lake_fish');

    // 2) Nehirler ve Köprüler
    const riverSegs = [];
    this.bridges = [];
    for (const e of edges) {
      if (e.kind !== 'river' && e.kind !== 'bridge') continue;
      const pts = e.path || [];
      for (let i = 0; i < pts.length - 1; i++) {
        riverSegs.push([pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]]);
      }
      if (e.kind === 'bridge' && pts.length > 0) {
        const mid = pts[Math.floor(pts.length / 2)];
        this.bridges.push({ lx: mid[0], ly: mid[1], r: 28 });
      }
    }

    // 3) 3B Dağlar ve Maden Kayalıkları (seed 254052 için Blender'dan birebir çıkarılmış liste + genel fallback)
    const tGrid = loadTerrainGridForSeed(cont.seed, cont.mapId);
    this.terrainGrid = tGrid && tGrid.cols === this.cols && tGrid.rows === this.rows ? tGrid : null;
    const bakedMtns = loadObstaclesForSeed(cont.seed, cont.mapId);
    if (bakedMtns && bakedMtns.length > 0) {
      this.mountains = bakedMtns;
    } else {
      // Farklı seed'ler için deterministik dağ sırtı + maden kayalıkları
      const roadPairs = new Set((cont.roads || []).map(([a, b]) => `${Math.min(a, b)}-${Math.max(a, b)}`));
      const mtns = [];
      for (const e of edges) {
        if (e.zoneB < 0 || e.kind === 'river' || e.kind === 'bridge') continue;
        const k = `${Math.min(e.zoneA, e.zoneB)}-${Math.max(e.zoneA, e.zoneB)}`;
        if (roadPairs.has(k)) continue;
        const za = zones[e.zoneA], zb = zones[e.zoneB];
        if (!za || !zb) continue;
        if (za.biome === 'mine' || zb.biome === 'mine' || za.biome === 'goblin' || zb.biome === 'goblin' || za.ring === 'core' || zb.ring === 'core') {
          const pts = e.path || [];
          const mid = pts[Math.floor(pts.length / 2)];
          if (mid && !za.isSpawn && !zb.isSpawn) {
            mtns.push({ lx: mid[0], ly: mid[1], r: 24, kind: 'peak' });
          }
        }
      }
      this.mountains = mtns;
    }

    // 4) Statik ızgarayı doldur (kara, okyanus, göl, nehir)
    for (let cy = 0; cy < this.rows; cy++) {
      const ly = (cy + 0.5) * CELL;
      for (let cx = 0; cx < this.cols; cx++) {
        const lx = (cx + 0.5) * CELL;
        const idx = cy * this.cols + cx;
        const zid = this.zoneAtLogical(cont, lx, ly);
        this.cellZone[idx] = zid;
        if (zid < 0) {
          this.terrain[idx] = FLAG_OCEAN;
          continue;
        }
        let flags = 0;

        // Göl havzası: Blender ızgarası varsa birebir (organik göl kıyısı), yoksa analitik formül
        if (this.terrainGrid) {
          if (this.terrainGrid.lake[idx]) flags |= FLAG_LAKE;
          if (this.terrainGrid.mountain[idx]) flags |= FLAG_MOUNTAIN;
        }
        for (let i = 0; !this.terrainGrid && i < this.lakes.length; i++) {
          const lz = this.lakes[i];
          const dxM = (lx - lz.cx) * L_TO_M;
          const dyM = (ly - lz.cy) * L_TO_M;
          if (dxM * dxM + dyM * dyM > 78) continue;
          const checkLake = (xM, yM) => {
            const ang = Math.atan2(yM, xM);
            const rad = 4.35 + 0.80 * Math.sin(ang * 3.0 + lz.id) + 0.45 * Math.cos(ang * 2.0 - lz.id * 0.7) + 0.55;
            return Math.hypot(xM * 0.88, yM * 1.12) < rad;
          };
          // Hem gerçek göl tabanı hem Z=-0.85m su yüzeyinin +Y izometrik izdüşümü engellenir!
          if (checkLake(dxM, dyM) || checkLake(dxM, dyM - 0.85)) { flags |= FLAG_LAKE; break; }
        }

        // Nehir kanyonu testi
        if (!(flags & FLAG_LAKE) && riverSegs.length > 0) {
          const rivR2 = (1.02 / L_TO_M) ** 2;
          for (let i = 0; i < riverSegs.length; i++) {
            const s = riverSegs[i];
            if (pointSegDist2(lx, ly, s[0], s[1], s[2], s[3]) < rivR2) {
              flags |= FLAG_RIVER;
              break;
            }
          }
        }

        this.terrain[idx] = flags;
      }
    }

    // 5) 3B Dağ tabanlarını damgala (ana yolların / spawn merkezlerinin üstünü kapatmadan)
    const spawnZones = zones.filter((z) => z.isSpawn);
    // Blender ızgarası varsa sıradağlar zaten piksel-doğru damgalandı (eski daire listesi kullanılmaz)
    for (const m of (this.terrainGrid ? [] : this.mountains)) {
      // Başlangıç kale meydanını bozma
      if (spawnZones.some((sz) => (m.lx - sz.cx) ** 2 + (m.ly - sz.cy) ** 2 < 88 * 88)) continue;
      // Bir köprünün tam üstünü tıkama
      if (this.bridges.some((b) => (m.lx - b.lx) ** 2 + (m.ly - b.ly) ** 2 < (m.r + 18) ** 2)) continue;
      const r = Math.max(12, Number(m.r) || 22);
      const x0 = Math.max(0, Math.floor((m.lx - r) / CELL));
      const x1 = Math.min(this.cols - 1, Math.floor((m.lx + r) / CELL));
      const y0 = Math.max(0, Math.floor((m.ly - r) / CELL));
      const y1 = Math.min(this.rows - 1, Math.floor((m.ly + r) / CELL));
      const r2 = r * r;
      for (let cy = y0; cy <= y1; cy++) {
        const ly = (cy + 0.5) * CELL;
        for (let cx = x0; cx <= x1; cx++) {
          const lx = (cx + 0.5) * CELL;
          if ((lx - m.lx) ** 2 + (ly - m.ly) ** 2 <= r2) {
            this.terrain[cy * this.cols + cx] |= FLAG_MOUNTAIN;
          }
        }
      }
    }

    // 6) Köprü geçitlerini nehir üstünde kesinlikle aç!
    for (const b of this.bridges) {
      const r = b.r || 28;
      const x0 = Math.max(0, Math.floor((b.lx - r) / CELL));
      const x1 = Math.min(this.cols - 1, Math.floor((b.lx + r) / CELL));
      const y0 = Math.max(0, Math.floor((b.ly - r) / CELL));
      const y1 = Math.min(this.rows - 1, Math.floor((b.ly + r) / CELL));
      const r2 = r * r;
      for (let cy = y0; cy <= y1; cy++) {
        const ly = (cy + 0.5) * CELL;
        for (let cx = x0; cx <= x1; cx++) {
          const lx = (cx + 0.5) * CELL;
          const idx = cy * this.cols + cx;
          if (!(this.terrain[idx] & FLAG_OCEAN) && (lx - b.lx) ** 2 + (ly - b.ly) ** 2 <= r2) {
            this.terrain[idx] = (this.terrain[idx] & ~(FLAG_RIVER | FLAG_MOUNTAIN)) | FLAG_BRIDGE;
          }
        }
      }
    }

    // 6a) Görsel uyum: kalın sırtların çimenli etek (omuz) katmanını yürünebilir yap
    if (this.terrainGrid) this._relaxMountainRim();

    // 6b) Ulaşılabilirlik güvencesi: sıradağ halkası hiçbir bölgeyi tamamen kapatmasın.
    if (this.terrainGrid) this._ensureZonesReachable();

    // 7) Dağ / okyanus / su kenarlarına 1 hücrelik yumuşak clearance halkası (+14 A* maliyeti)
    this.staticClearance.fill(0);
    for (let cy = 1; cy < this.rows - 1; cy++) {
      for (let cx = 1; cx < this.cols - 1; cx++) {
        const idx = cy * this.cols + cx;
        const tf = this.terrain[idx];
        if (tf & (FLAG_MOUNTAIN | FLAG_OCEAN | FLAG_LAKE | FLAG_RIVER)) continue;
        let nearObs = false;
        for (let d = 0; d < 8; d++) {
          const ntf = this.terrain[(cy + DIRS[d][1]) * this.cols + (cx + DIRS[d][0])];
          if ((ntf & (FLAG_MOUNTAIN | FLAG_OCEAN)) || ((ntf & (FLAG_LAKE | FLAG_RIVER)) && !(ntf & FLAG_BRIDGE))) {
            nearObs = true;
            break;
          }
        }
        if (nearObs) this.staticClearance[idx] = 1;
      }
    }

    // İnşa önizlemesi sunucuyla aynı kararı versin: istemciye ham dağ/göl maskesinin yanında buradaki son engel katmanı
    // (deniz, nehir, açılan etek ve geçitler dahil) da gider. raw önbellekte ortaktır, kopyası genişletilir.
    if (this.terrainGrid) {
      const bits = Buffer.alloc(Math.ceil(this.size / 8));
      for (let i = 0; i < this.size; i++) if (this._isStaticBlockedIdx(i)) bits[i >> 3] |= 128 >> (i & 7);
      this.terrainGrid = { ...this.terrainGrid, raw: { ...this.terrainGrid.raw, blocked: bits.toString('base64') } };
    }

    // 8) Geçit genişliği alanı (dar boğaz tespiti: kalabalık itişmesi burada yumuşar)
    this._bakeStaticDist();
  }

  _isStaticBlockedIdx(idx, lakesFrozen = false) {
    const tf = this.terrain[idx];
    if (tf & (FLAG_OCEAN | FLAG_MOUNTAIN)) return true;
    return !lakesFrozen && !!(tf & (FLAG_LAKE | FLAG_RIVER)) && !(tf & FLAG_BRIDGE);
  }

  /** Çok kaynaklı BFS: her hücrenin en yakın dağ/su/okyanus hücresine Chebyshev mesafesi (8'de kesilir) */
  _bakeStaticDist() {
    const cols = this.cols, rows = this.rows, dist = this.staticDist;
    const q = new Int32Array(this.size);
    let h = 0, t = 0;
    for (let i = 0; i < this.size; i++) {
      if (this._isStaticBlockedIdx(i)) { dist[i] = 0; q[t++] = i; } else dist[i] = 8;
    }
    while (h < t) {
      const i = q[h++];
      const nd = dist[i] + 1;
      if (nd >= 8) continue;
      const x = i % cols, y = (i / cols) | 0;
      for (let d = 0; d < 8; d++) {
        const nx = x + DIRS[d][0], ny = y + DIRS[d][1];
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const j = ny * cols + nx;
        if (dist[j] > nd) { dist[j] = nd; q[t++] = j; }
      }
    }
  }

  /** Noktadaki geçit genişliği (hücre): en yakın statik engele mesafe. ≤2 → dar geçit / dağ eteği */
  clearanceAt(lx, ly) {
    return this.staticDist[this.toCell(lx, ly).idx];
  }

  /**
   * Blender maskesi dağın çimenli eteğini (mtn > 0.45 m omuz) da engel sayıyor; ekranda düz çayır görünen bu
   * dış katmanda askerler "görünmez duvara" çarpıyordu. Yalnız KALIN sırtların (içinde ≥3 hücre derinlik, yani ≥5 hücre kalınlık olan)
   * dış 1 hücrelik katmanı açılır: geriye en az 3 hücre kalınlık kaldığından sırttan sızıntı / yeni geçit açılmaz.
   */
  _relaxMountainRim() {
    const cols = this.cols, rows = this.rows;
    const isM = (i) => (this.terrain[i] & FLAG_MOUNTAIN) !== 0;
    // Dağ içi Chebyshev derinliği (sınır hücresi = 1)
    const depth = new Uint8Array(this.size);
    const q = new Int32Array(this.size);
    let h = 0, t = 0;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        if (!isM(i)) continue;
        let edge = x === 0 || y === 0 || x === cols - 1 || y === rows - 1;
        for (let d = 0; !edge && d < 8; d++) {
          if (!isM((y + DIRS[d][1]) * cols + (x + DIRS[d][0]))) edge = true;
        }
        if (edge) { depth[i] = 1; q[t++] = i; }
      }
    }
    while (h < t) {
      const i = q[h++];
      const x = i % cols, y = (i / cols) | 0;
      for (let d = 0; d < 8; d++) {
        const nx = x + DIRS[d][0], ny = y + DIRS[d][1];
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const j = ny * cols + nx;
        if (isM(j) && depth[j] === 0) { depth[j] = depth[i] + 1; q[t++] = j; }
      }
    }
    const open = [];
    for (let y = 1; y < rows - 1; y++) {
      for (let x = 1; x < cols - 1; x++) {
        const i = y * cols + x;
        if (depth[i] !== 1) continue;
        let thick = false;
        for (let oy = -2; oy <= 2 && !thick; oy++) {
          for (let ox = -2; ox <= 2; ox++) {
            const xx = x + ox, yy = y + oy;
            if (xx < 0 || yy < 0 || xx >= cols || yy >= rows) continue;
            if (depth[yy * cols + xx] >= 3) { thick = true; break; }
          }
        }
        if (thick) open.push(i);
      }
    }
    // Basit-nokta testi (canlı): hücreyi açmak iki ayrı boş bölgeyi yerelde birleştiriyorsa (ince duvar/kavşak) açma.
    // A* çapraz köşe kesmediği için boş alan 4-komşulukla bağlıdır.
    const free = (i) => !this._isStaticBlockedIdx(i);
    let opened = 0;
    for (const i of open) {
      const n = free(i - cols), e = free(i + 1), s = free(i + cols), w = free(i - 1);
      const ne = free(i - cols + 1), se = free(i + cols + 1), sw = free(i + cols - 1), nw = free(i - cols - 1);
      const edges = [n, e, s, w];
      const links = [n && e && ne, e && s && se, s && w && sw, w && n && nw]; // k ↔ k+1 köşe bağı
      const cnt = edges.filter(Boolean).length;
      if (cnt === 0) continue;
      let linked = 0;
      for (let k = 0; k < 4; k++) if (links[k]) linked++;
      const comps = cnt === 4 ? Math.max(1, cnt - linked) : cnt - linked;
      if (comps > 1) continue;
      this.terrain[i] &= ~FLAG_MOUNTAIN;
      opened++;
    }
    this.rimCellsOpened = opened;
  }

  markDirty() {
    this.structDirty = true;
  }

  /** Tüm canlı binaları, duvarları (dost+düşman) ve kurt ini kayalarını dinamik katmana damgalar */
  syncStructures(players, wolfDens, structLogicalCenterFn, structExclRadiusFn) {
    if (!this.structDirty) return;
    this.structDirty = false;
    this.dynVersion++;
    this.dyn.fill(0);
    this.dynClearance.fill(0);
    this.wallTeam.fill(0);
    this._soft.fill(0);
    this._hard.fill(0);
    const defs = [];   // savunmalar (kod 1..6)
    if (!this.isoBasis) {   // inşa karesinin mantıksal düzlemdeki yeri: başlangıç ve iki eksen
      const at = (gx, gy) => structLogicalCenterFn({ code: 1, gx, gy }), o = at(0, 0), x = at(1, 0), y = at(0, 1);
      this.isoBasis = [o, { lx: x.lx - o.lx, ly: x.ly - o.ly }, { lx: y.lx - o.lx, ly: y.ly - o.ly }];
    }

    const stampDisk = (lx, ly, r, flag, teamIdx = 0, def = 0) => {
      const x0 = Math.max(0, Math.floor((lx - r) / CELL));
      const x1 = Math.min(this.cols - 1, Math.floor((lx + r) / CELL));
      const y0 = Math.max(0, Math.floor((ly - r) / CELL));
      const y1 = Math.min(this.rows - 1, Math.floor((ly + r) / CELL));
      const r2 = r * r;
      for (let cy = y0; cy <= y1; cy++) {
        const py = (cy + 0.5) * CELL;
        for (let cx = x0; cx <= x1; cx++) {
          const px = (cx + 0.5) * CELL;
          const d2 = (px - lx) ** 2 + (py - ly) ** 2;
          if (d2 <= r2) {
            const idx = cy * this.cols + cx;
            this.dyn[idx] |= flag;
            if (!def) this._hard[idx] = 1;
            else if (!this._soft[idx] || d2 < this._softD[idx]) { this._soft[idx] = def; this._softD[idx] = d2; }
            if (teamIdx && !(this.dyn[idx] & SFLAG_SOLID)) {
              this.wallTeam[idx] = teamIdx;
            }
          }
        }
      }
    };

    for (const p of players.values()) {
      if (p.eliminatedAt) continue;
      const tIdx = this._teamIdx(p.teamId || p.id);
      for (const st of p.structures) {
        if (st.hp <= 0) continue;
        const sp = structLogicalCenterFn(st);
        const def = st.code >= 1 && st.code <= 6 ? defs.push({ st, team: tIdx, lx: sp.lx, ly: sp.ly, kept: false }) : 0;
        if (st.code === 1) {
          // Ahşap Duvar: r=8.2 -> bitişik duvarlar tam sızdırmaz (16.4 > 11.76), 1-hücre boşluk temiz geçit (11.76 > 8.2)!
          stampDisk(sp.lx, sp.ly, 8.2, SFLAG_WOOD_WALL, tIdx, def);
        } else if (st.code === 2) {
          // Taş Duvar: r=8.2
          stampDisk(sp.lx, sp.ly, 8.2, SFLAG_STONE_WALL, tIdx, def);
        } else {
          const exR = structExclRadiusFn(st.code);
          stampDisk(sp.lx, sp.ly, exR + 1.5, SFLAG_SOLID, 0, def);
        }
      }
    }

    for (const den of wolfDens || []) {
      stampDisk(den.denWx, den.denWy, den.destroyed ? 16 : 20, SFLAG_SOLID, 0);
    }

    AutoGate.apply(this, defs, (idx, st, team) => {
      this.dyn[idx] = SFLAG_GATE | (st.code === 1 ? SFLAG_WOOD_WALL : SFLAG_STONE_WALL);
      this.wallTeam[idx] = team;
    }, (idx) => { if (!(this.dyn[idx] & SFLAG_SOLID)) this.dyn[idx] |= SFLAG_SHUT; });

    // Katı binaların 1-hücre komşuluğuna yumuşak clearance halkası (+14 A* maliyeti)
    for (let cy = 1; cy < this.rows - 1; cy++) {
      for (let cx = 1; cx < this.cols - 1; cx++) {
        const idx = cy * this.cols + cx;
        if (this.dyn[idx] & SFLAG_SOLID) {
          for (let d = 0; d < 8; d++) {
            const nIdx = (cy + DIRS[d][1]) * this.cols + (cx + DIRS[d][0]);
            if (!(this.dyn[nIdx] & SFLAG_SOLID)) this.dynClearance[nIdx] = 1;
          }
        }
      }
    }
  }

  /** Dağ ızgarası bir bölgeyi diğerlerinden koparırsa, en ince dağ şeridinden bir geçit açar (tekrarlı) */
  _ensureZonesReachable() {
    const cols = this.cols, rows = this.rows;
    const walk = (i) => !(this.terrain[i] & (FLAG_OCEAN | FLAG_MOUNTAIN)) &&
      (!(this.terrain[i] & (FLAG_LAKE | FLAG_RIVER)) || (this.terrain[i] & FLAG_BRIDGE));
    const zones = this.continent.zones || [];
    for (let pass = 0; pass < 12; pass++) {
      // Bağlı bileşen etiketleri (4-komşu)
      const lab = new Int32Array(this.size).fill(-1);
      const sizes = [];
      const q = new Int32Array(this.size);
      for (let s0 = 0; s0 < this.size; s0++) {
        if (lab[s0] !== -1 || !walk(s0)) continue;
        const id = sizes.length;
        let h = 0, t = 0;
        q[t++] = s0; lab[s0] = id;
        while (h < t) {
          const i = q[h++];
          const x = i % cols, y = (i / cols) | 0;
          if (x > 0 && lab[i - 1] === -1 && walk(i - 1)) { lab[i - 1] = id; q[t++] = i - 1; }
          if (x < cols - 1 && lab[i + 1] === -1 && walk(i + 1)) { lab[i + 1] = id; q[t++] = i + 1; }
          if (y > 0 && lab[i - cols] === -1 && walk(i - cols)) { lab[i - cols] = id; q[t++] = i - cols; }
          if (y < rows - 1 && lab[i + cols] === -1 && walk(i + cols)) { lab[i + cols] = id; q[t++] = i + cols; }
        }
        sizes.push(t);
      }
      if (!sizes.length) return;
      let main = 0;
      for (let k = 1; k < sizes.length; k++) if (sizes[k] > sizes[main]) main = k;
      // Ana bileşende olmayan bölge merkezi var mı?
      let cut = null;
      for (const z of zones) {
        if (z.biome === 'lake_fish') continue;
        const { idx } = this.toCell(z.cx, z.cy);
        if (!walk(idx) || lab[idx] === main) continue;
        cut = lab[idx];
        break;
      }
      if (cut === null) return;
      // Kopuk bileşenden ana bileşene, yalnız dağ hücrelerinden geçen en kısa yolu bul (BFS) ve 3 hücre genişlikte aç
      const prev = new Int32Array(this.size).fill(-2);
      let h = 0, t = 0;
      for (let i = 0; i < this.size; i++) if (lab[i] === cut) { prev[i] = -1; q[t++] = i; }
      let hit = -1;
      while (h < t && hit < 0) {
        const i = q[h++];
        const x = i % cols, y = (i / cols) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
          const j = ny * cols + nx;
          if (prev[j] !== -2) continue;
          if (lab[j] === main) { prev[j] = i; hit = j; break; }
          if (!(this.terrain[j] & FLAG_MOUNTAIN) || (this.terrain[j] & FLAG_OCEAN)) continue;
          prev[j] = i; q[t++] = j;
        }
      }
      if (hit < 0) return;
      for (let i = prev[hit]; i >= 0 && prev[i] !== -1; i = prev[i]) {
        const x = i % cols, y = (i / cols) | 0;
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
          const xx = x + ox, yy = y + oy;
          if (xx < 0 || yy < 0 || xx >= cols || yy >= rows) continue;
          this.terrain[yy * cols + xx] &= ~FLAG_MOUNTAIN;
        }
      }
      this.passesCarved = (this.passesCarved || 0) + 1;
    }
  }

  /** Yalnızca statik arazi (okyanus, dağ, donmamış göl/nehir) engeli mi? */
  isTerrainBlocked(lx, ly, lakesFrozen = false) {
    const { idx } = this.toCell(lx, ly);
    const tf = this.terrain[idx];
    if (tf & (FLAG_OCEAN | FLAG_MOUNTAIN)) return true;
    if (!lakesFrozen && (tf & (FLAG_LAKE | FLAG_RIVER)) && !(tf & FLAG_BRIDGE)) return true;
    return false;
  }

  /** Noktanın hücresi bina / in gövdesine mi düşüyor? (A* bu hücreye giremez; yuva da oraya konmaz) */
  isSolidAt(lx, ly) {
    return !!(this.dyn[this.toCell(lx, ly).idx] & SFLAG_SOLID);
  }

  /** Kışta buz tutmuş göl/nehir yüzeyi mi? (köprü hariç) — "donma bölgesi" */
  isFrozenWater(lx, ly, lakesFrozen = false) {
    if (!lakesFrozen) return false;
    const { idx } = this.toCell(lx, ly);
    const tf = this.terrain[idx];
    return !!((tf & (FLAG_LAKE | FLAG_RIVER)) && !(tf & FLAG_BRIDGE) && !(tf & (FLAG_OCEAN | FLAG_MOUNTAIN)));
  }

  /** Hücre geçiş maliyeti: 0 = geçilemez, 1 = açık zemin, >1 = yüksek maliyetli düşman duvarı (gedik açma) */
  _cellCost(idx, myTeamIdx, lakesFrozen, allowBreach, isWild, goalIdx, startIdx) {
    const tf = this.terrain[idx];
    if (tf & (FLAG_OCEAN | FLAG_MOUNTAIN)) return 0;
    if (!lakesFrozen && (tf & (FLAG_LAKE | FLAG_RIVER)) && !(tf & FLAG_BRIDGE)) return 0;

    if (idx === startIdx || idx === goalIdx) return 1.0;

    const df = this.dyn[idx];
    if (!df) {
      // Dağ/su/bina kenarına 1 hücre yakınlıkta yumuşak +14 maliyet: rotalar kaya köşesini sıyırmaz!
      // Dağ/su kenarı yalnız hafif cezalı (2.2): dar dağ geçidi tamamen kenar hücresidir; eski ×15 maliyet
      // geçidi "kapalı" gösterip birlikleri dağın öbür kolundan uzun tura gönderiyordu.
      if (this.dynClearance[idx]) return 6.0;
      return this.staticClearance[idx] ? 2.2 : 1.0;
    }
    if (df & SFLAG_SOLID) return 0;

    // Duvar (Ahşap veya Taş)
    const wTeam = this.wallTeam[idx];
    if (wTeam === myTeamIdx && myTeamIdx !== 0) {
      if (df & SFLAG_GATE) return 2.0;
      if (df & SFLAG_SHUT) return 45.0;
      // AKILLI DOST DUVARI: Açık kapı (cost=1) her zaman tercih edilir, ama 4 tarafı kapalı surda
      // dost askerler +10 maliyetli kapı geçişiyle ASLA içeride hapis kalmaz!
      return 10.0;
    }
    if (!allowBreach) return 0;
    if (isWild) {
      // Kurtlar yalnız Ahşap Çiti (SFLAG_WOOD_WALL) kemirir; Taş Duvarı (SFLAG_STONE_WALL) aşamaz!
      if (df & SFLAG_STONE_WALL) return 0;
      if (df & SFLAG_WOOD_WALL) return 18.0;
      return 0;
    }
    // Düşman askeri: yakınlarda açık kapı/boşluk varsa kesinlikle orayı tercih eder (cost=1),
    // sur tamamen kapalıysa en zayıf noktadan gedik açar (Ahşap Duvar: 65, Taş Duvar: 130)!
    return (df & SFLAG_STONE_WALL) ? 130.0 : 65.0;
  }

  /** _cellCost'un bütün ızgara için hazır hâli; yapı/duvar değişene dek takım başına saklanır (A* iç döngüsü yalnız dizi okur) */
  _costGrid(teamIdx, lakesFrozen, allowBreach, isWild) {
    const key = teamIdx * 8 + (lakesFrozen ? 4 : 0) + (allowBreach ? 2 : 0) + (isWild ? 1 : 0);
    let g = this._costGrids.get(key);
    if (!g) this._costGrids.set(key, g = { ver: -1, cost: new Float64Array(this.size) });
    if (g.ver !== this.dynVersion) {
      g.ver = this.dynVersion;
      for (let i = 0; i < this.size; i++) g.cost[i] = this._cellCost(i, teamIdx, lakesFrozen, allowBreach, isWild, -1, -1);
    }
    return g.cost;
  }

  /** Verilen noktaya en yakın geçilebilir hücreyi (spiral taramayla) bulur */
  findNearestWalkable(lx, ly, lakesFrozen = false, teamId = null, maxRings = 16, zid = -1) {
    const tIdx = this._teamIdx(teamId);
    const isOpenCell = (idx) => {
      if (zid >= 0 && this.cellZone[idx] !== zid) return false;
      const tf = this.terrain[idx];
      if (tf & (FLAG_OCEAN | FLAG_MOUNTAIN)) return false;
      if (!lakesFrozen && (tf & (FLAG_LAKE | FLAG_RIVER)) && !(tf & FLAG_BRIDGE)) return false;
      return this.dyn[idx] === 0;
    };
    const c0 = this.toCell(lx, ly);
    if (isOpenCell(c0.idx)) {
      return { wx: lx, wy: ly, cx: c0.cx, cy: c0.cy, idx: c0.idx };
    }
    let best = null, bestD2 = Infinity;
    for (let r = 1; r <= maxRings; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dy = -r; dy <= r; dy++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const cx = c0.cx + dx, cy = c0.cy + dy;
          if (cx < 0 || cx >= this.cols || cy < 0 || cy >= this.rows) continue;
          const idx = cy * this.cols + cx;
          if (isOpenCell(idx)) {
            const p = this.cellCenter(cx, cy);
            const d2 = (p.wx - lx) ** 2 + (p.wy - ly) ** 2;
            if (d2 < bestD2) { bestD2 = d2; best = { wx: p.wx, wy: p.wy, cx, cy, idx }; }
          }
        }
      }
      if (best) return best;
    }
    return { wx: lx, wy: ly, cx: c0.cx, cy: c0.cy, idx: c0.idx };
  }

  /**
   * Nokta dağ/bina arasında kapalı kalmış küçük bir cepte (≤ POCKET_MAX hücre) mi? Öyleyse cebin dışındaki en yakın açık
   * hücreyi, değilse null döndürür. (Duvarlar engel sayılmaz: dost surdan kapı geçişi, düşman surunda gedik var.)
   */
  pocketExit(lx, ly, lakesFrozen = false) {
    const POCKET_MAX = 40;
    const cols = this.cols, rows = this.rows;
    const open = (i) => !this._isStaticBlockedIdx(i, lakesFrozen) && !(this.dyn[i] & SFLAG_SOLID);
    const s0 = this.toCell(lx, ly).idx;
    const cells = [s0], seen = new Set(cells);
    if (open(s0)) for (let h = 0; h < cells.length; h++) {
      const i = cells[h], x = i % cols, y = (i / cols) | 0;
      for (let d = 0; d < 4; d++) {
        const nx = x + DIR_X[d], ny = y + DIR_Y[d], j = ny * cols + nx;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || seen.has(j) || !open(j)) continue;
        if (cells.length >= POCKET_MAX) return null;
        seen.add(j); cells.push(j);
      }
    }
    // Çevredeki açık hücrelerden, kendisi de cep olmayan en yakını
    const c0 = this.toCell(lx, ly);
    for (let r = 1; r <= 16; r++) {
      let best = null, bd = Infinity;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const cx = c0.cx + dx, cy = c0.cy + dy, i = cy * cols + cx;
        if (cx < 0 || cy < 0 || cx >= cols || cy >= rows || seen.has(i) || this.dyn[i] || !open(i)) continue;
        const p = this.cellCenter(cx, cy), d2 = (p.wx - lx) ** 2 + (p.wy - ly) ** 2;
        if (d2 < bd && this._reach(i, POCKET_MAX, open)) { bd = d2; best = p; }
      }
      if (best) return best;
    }
    return null;
  }

  /** Noktadan bölgenin dışına hiç çıkmadan yürünerek varılan hücreler (en az max tane bulunca durur), yakından uzağa. Duvarlar engel sayılmaz: bkz. pocketExit */
  zoneReach(lx, ly, zid, lakesFrozen = false, max = Infinity) {
    const cols = this.cols, rows = this.rows, seen = new Set([this.toCell(lx, ly).idx]);
    for (const i of seen) {                          // Set gezilirken eklenenler de sırayla gezilir
      if (seen.size >= max) break;
      const x = i % cols, y = (i / cols) | 0;
      for (let d = 0; d < 4; d++) {
        const nx = x + DIR_X[d], ny = y + DIR_Y[d], j = ny * cols + nx;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || seen.has(j) || this.cellZone[j] !== zid) continue;
        if (!this._isStaticBlockedIdx(j, lakesFrozen) && !(this.dyn[j] & SFLAG_SOLID)) seen.add(j);
      }
    }
    return seen;
  }

  /** Hücreden en az n hücreye 4 komşulukla yayılınabiliyor mu? */
  _reach(i0, n, open) {
    const q = [i0], seen = new Set(q), cols = this.cols, rows = this.rows;
    for (let h = 0; h < q.length; h++) {
      const x = q[h] % cols, y = (q[h] / cols) | 0;
      for (let d = 0; d < 4; d++) {
        const nx = x + DIR_X[d], ny = y + DIR_Y[d], j = ny * cols + nx;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || seen.has(j) || !open(j)) continue;
        if (q.length >= n) return true;
        seen.add(j); q.push(j);
      }
    }
    return false;
  }

  /**
   * Dağın / gölün üstüne tıklanan hedefi iptal etmeden en yakın yürünebilir etek hücresine yuvarlar.
   * (fromX, fromY) verilirse (grubun konumu) önce tıklamadan gruba doğru ilerleyen ışında ilk açık hücre
   * denenir: böylece sırtın grubun olduğu yakasına iner, dağın arkasına dolaştırmaz.
   */
  nearestWalkablePoint(lx, ly, lakesFrozen = false, teamId = null, fromX = null, fromY = null) {
    const c0 = this.toCell(lx, ly);
    if (!this._isStaticBlockedIdx(c0.idx, lakesFrozen) && this.dyn[c0.idx] === 0) return { wx: lx, wy: ly, snapped: false };
    const near = this.findNearestWalkable(lx, ly, lakesFrozen, teamId, 24);
    const dNear = Math.hypot(near.wx - lx, near.wy - ly);
    if (Number.isFinite(fromX) && Number.isFinite(fromY)) {
      const dx = fromX - lx, dy = fromY - ly;
      const len = Math.hypot(dx, dy);
      if (len > 1) {
        const stepL = CELL * 0.5;
        for (let t = stepL; t <= Math.min(len, 260); t += stepL) {
          const px = lx + (dx / len) * t, py = ly + (dy / len) * t;
          const c = this.toCell(px, py);
          if (this._isStaticBlockedIdx(c.idx, lakesFrozen) || this.dyn[c.idx] !== 0) continue;
          // Grubun yakası makul yakınsa onu seç (sırtın öbür eteği çok daha yakın olsa bile)
          if (t <= dNear + 60) {
            const cc = this.cellCenter(c.cx, c.cy);
            return { wx: cc.wx, wy: cc.wy, snapped: true };
          }
          break;
        }
      }
    }
    return { wx: near.wx, wy: near.wy, snapped: true };
  }

  /**
   * İki hücre arasında %100 engelsiz (duvarsız, dağsız, gölsüz, binasız ve cezalı bölgeden geçmeyen) düz görüş hattı var mı?
   * freeZone: cezalı olsa da hattın geçebildiği tek bölge (zaten içinde yürünen bölge)
   * gates: kapalı bölge geçişleri (blitz.js → _turfOf); hat böyle bir sınırı aşıyorsa görüş yok sayılır
   */
  hasClearLine(cx0, cy0, cx1, cy1, myTeamIdx, lakesFrozen, avoidZones = null, freeZone = -1, gates = null) {
    let x0 = cx0, y0 = cy0, pz = -1;
    const dx = Math.abs(cx1 - x0), dy = Math.abs(cy1 - y0);
    const sx = x0 < cx1 ? 1 : -1, sy = y0 < cy1 ? 1 : -1;
    let err = dx - dy;
    let steps = 0;
    const maxSteps = dx + dy + 4;
    while (steps++ < maxSteps) {
      if (gates) {
        const z = this.cellZone[y0 * this.cols + x0];
        if (z !== pz && z >= 0) { if (pz >= 0 && gates[pz * this.zoneN + z]) return false; pz = z; }
      }
      if (!(x0 === cx0 && y0 === cy0) && !(x0 === cx1 && y0 === cy1)) {
        const idx = y0 * this.cols + x0;
        const tf = this.terrain[idx];
        if (tf & (FLAG_OCEAN | FLAG_MOUNTAIN)) return false;
        if (!lakesFrozen && (tf & (FLAG_LAKE | FLAG_RIVER)) && !(tf & FLAG_BRIDGE)) return false;
        if (this.dyn[idx] !== 0) return false;
        if (avoidZones) {
          const cz = this.cellZone[idx];
          if (cz >= 0 && avoidZones[cz] && cz !== freeZone) return false;
        }
      }
      if (x0 === cx1 && y0 === cy1) return true;
      const e2 = err * 2;
      const stepX = e2 > -dy;
      const stepY = e2 < dx;
      if (stepX && stepY) {
        // Çapraz geçerken her iki kardinal komşu da açık olmalı (duvar/dağ köşesini kesme!)
        const idxA = y0 * this.cols + (x0 + sx);
        const idxB = (y0 + sy) * this.cols + x0;
        if (this.dyn[idxA] !== 0 || this.dyn[idxB] !== 0) return false;
        const tfA = this.terrain[idxA], tfB = this.terrain[idxB];
        if (tfA & (FLAG_OCEAN | FLAG_MOUNTAIN)) return false;
        if (tfB & (FLAG_OCEAN | FLAG_MOUNTAIN)) return false;
        if (!lakesFrozen && (((tfA & (FLAG_LAKE | FLAG_RIVER)) && !(tfA & FLAG_BRIDGE)) || ((tfB & (FLAG_LAKE | FLAG_RIVER)) && !(tfB & FLAG_BRIDGE)))) return false;
      }
      if (stepX) { err -= dy; x0 += sx; }
      if (stepY) { err += dx; y0 += sy; }
    }
    return true;
  }

  /** Verilen mantıksal koordinat hücresinde düşmana ait bir duvar (Ahşap/Taş) var mı? */
  isHostileWallAt(lx, ly, myTeamIdx = 0) {
    const { idx } = this.toCell(lx, ly);
    const df = this.dyn[idx];
    if (!(df & (SFLAG_WOOD_WALL | SFLAG_STONE_WALL))) return false;
    const wt = this.wallTeam[idx];
    return !(wt && wt === myTeamIdx);
  }

  /** Yarıçap duyarlı geniş görüş hattı: merkez ışın + ±radius*0.8 dik iki omuz ışını kontrolü! */
  hasWideClearLine(x0, y0, x1, y1, radius = 7, myTeamIdx = 0, lakesFrozen = false, avoidZones = null, freeZone = -1, gates = null) {
    const c0 = this.toCell(x0, y0);
    const c1 = this.toCell(x1, y1);
    if (!this.hasClearLine(c0.cx, c0.cy, c1.cx, c1.cy, myTeamIdx, lakesFrozen, avoidZones, freeZone, gates)) return false;
    const dx = x1 - x0, dy = y1 - y0;
    const d = Math.hypot(dx, dy);
    if (d < 4 || radius <= 0) return true;
    const off = radius * 0.8;
    const px = (-dy / d) * off, py = (dx / d) * off;
    const l0 = this.toCell(x0 + px, y0 + py), l1 = this.toCell(x1 + px, y1 + py);
    if (!this.hasClearLine(l0.cx, l0.cy, l1.cx, l1.cy, myTeamIdx, lakesFrozen, avoidZones, freeZone)) return false;
    const r0 = this.toCell(x0 - px, y0 - py), r1 = this.toCell(x1 - px, y1 - py);
    return this.hasClearLine(r0.cx, r0.cy, r1.cx, r1.cy, myTeamIdx, lakesFrozen, avoidZones, freeZone);
  }

  /** Bu hedefin yol alanı; yoksa ve add ise en uzun süredir kullanılmayan alan ona verilir */
  _field(goal, cost, avoid, gates, add) {
    const L = this._fields;
    let old = null;
    for (const f of L) {
      if (f.goal === goal && f.cost === cost && f.ver === this.dynVersion && sameMask(f.avoid, avoid) && sameMask(f.gates, gates)) { f.used = ++this._fieldUse; return f; }
      if (!old || f.used < old.used) old = f;
    }
    if (!add) return null;
    if (L.length < FIELDS) {
      const n = this.size;
      old = { dist: new Float32Array(n), next: new Int32Array(n), seen: new Uint32Array(n), done: new Uint32Array(n), nodes: new Int32Array(n * 4), f: new Float32Array(n * 4), stamp: 0 };
      L.push(old);
    }
    old.goal = goal; old.cost = cost; old.ver = this.dynVersion; old.avoid = avoid ? avoid.slice() : null; old.gates = gates ? gates.slice() : null;
    old.used = ++this._fieldUse;
    old.alt = -1;                // hedefe yol yoksa ona en yakın ulaşılan hücre
    if (++old.stamp >= 0x7ffffff0) { old.seen.fill(0); old.done.fill(0); old.stamp = 1; }
    old.nodes[0] = goal; old.f[0] = 0; old.dist[goal] = 0; old.next[goal] = -1; old.seen[goal] = old.stamp;
    old.heap = 1;
    return old;
  }

  /**
   * Alanı hedeften geriye doğru, istenen başlangıç hücresine varana dek büyütür (kaldığı yerden sürer). Aynı hedefe koşan
   * kalabalıkta haritayı asker başına yeniden taramak yerine herkes aynı alanı okur. Dönen: başlangıçtan hedefe yol var mı?
   */
  _growField(f, start) {
    const { dist, next, seen, done, nodes, f: key, stamp, cost, avoid, gates, goal } = f;
    const cols = this.cols, rows = this.rows, cellZone = this.cellZone, zoneN = this.zoneN;
    let n = f.heap, opened = 0;
    while (n > 0 && done[start] !== stamp) {
      const cur = nodes[0];
      if (--n > 0) {
        const lastN = nodes[n], lastF = key[n], half = n >> 1;
        let i = 0;
        while (i < half) {
          let ch = (i << 1) + 1;
          const r = ch + 1;
          if (r < n && key[r] < key[ch]) ch = r;
          if (lastF <= key[ch]) break;
          nodes[i] = nodes[ch]; key[i] = key[ch];
          i = ch;
        }
        nodes[i] = lastN; key[i] = lastF;
      }
      if (done[cur] === stamp) continue;
      done[cur] = stamp;
      opened++;
      // Adımın bedeli girilen hücrenindir (findPath ile aynı); geriye giderken girilen hücre cur'dur
      let enter = cur === goal ? 1 : cost[cur];
      const cz = cellZone[cur];
      if (avoid && cz >= 0) enter += AVOID_COST[avoid[cz]];
      const cx = cur % cols, cy = (cur - cx) / cols, g = dist[cur];
      for (let d = 0; d < 8; d++) {
        const ox = DIR_X[d], oy = DIR_Y[d], nx = cx + ox, ny = cy + oy;
        if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
        const j = ny * cols + nx;
        if (done[j] === stamp || cost[j] <= 0) continue;
        if (ox !== 0 && oy !== 0 && (cost[cy * cols + nx] <= 0 || cost[ny * cols + cx] <= 0)) continue;
        if (gates && cz >= 0) { const z = cellZone[j]; if (z !== cz && z >= 0 && gates[z * zoneN + cz]) continue; }
        const t = Math.fround(g + DIR_LEN[d] * enter);
        if (seen[j] === stamp && t >= dist[j]) continue;
        seen[j] = stamp; dist[j] = t; next[j] = cur;
        let i = n++;
        while (i > 0) {
          const p = (i - 1) >> 1;
          if (key[p] <= t) break;
          nodes[i] = nodes[p]; key[i] = key[p];
          i = p;
        }
        nodes[i] = j; key[i] = t;
      }
    }
    f.heap = n;
    this.work += opened;
    return done[start] === stamp;
  }

  /** A* arama (Binary Min-Heap, sıfır GC!): yolu out'a yazar; dönen: hedefe varıldı mı (varılmadıysa yol en yakın hücreye gider) */
  _search(sc, gc, cost, avoidZones, gates, lakesFrozen, maxExpansions, out) {
    if (++this._stamp >= 0x7ffffff0) {
      this._closed.fill(0);
      this._visited.fill(0);
      this._stamp = 1;
    }
    const curStamp = this._stamp;
    const cols = this.cols, rows = this.rows;
    const gScore = this._gScore;
    const parent = this._parent;
    const closed = this._closed;
    const visited = this._visited;
    const hNodes = this._heapNodes;
    const hF = this._heapF;
    const cellZone = this.cellZone, zoneN = this.zoneN;
    // Başlangıç ve hedef hücresi (bina/duvar içinde olsa da) geçilir sayılır; arama bitince ızgara eski hâline döner
    const scIdx = sc.idx, gcIdx = gc.idx, scCost = cost[scIdx], gcCost = cost[gcIdx];
    cost[scIdx] = this._isStaticBlockedIdx(scIdx, lakesFrozen) ? 0 : 1;
    cost[gcIdx] = this._isStaticBlockedIdx(gcIdx, lakesFrozen) ? 0 : 1;
    const goalCx = gc.cx, goalCy = gc.cy;

    let hx = Math.abs(sc.cx - goalCx), hy = Math.abs(sc.cy - goalCy);
    let bestH = hx > hy ? hx + (SQRT2 - 1) * hy : hy + (SQRT2 - 1) * hx;
    visited[scIdx] = curStamp;
    gScore[scIdx] = 0;
    parent[scIdx] = -1;
    hNodes[0] = scIdx;
    hF[0] = bestH;
    let heapSize = 1;
    let bestNode = scIdx;
    let expanded = 0;
    let found = false;

    while (heapSize > 0 && expanded < maxExpansions) {
      const cur = hNodes[0];
      if (--heapSize > 0) {
        const lastN = hNodes[heapSize], lastF = hF[heapSize];
        const half = heapSize >> 1;
        let i = 0;
        while (i < half) {
          let ch = (i << 1) + 1;
          const r = ch + 1;
          if (r < heapSize && hF[r] < hF[ch]) ch = r;
          if (lastF <= hF[ch]) break;
          hNodes[i] = hNodes[ch]; hF[i] = hF[ch];
          i = ch;
        }
        hNodes[i] = lastN; hF[i] = lastF;
      }
      if (closed[cur] === curStamp) continue;
      closed[cur] = curStamp;
      expanded++;

      if (cur === gcIdx) { found = true; bestNode = cur; break; }

      const cx = cur % cols;
      const cy = (cur - cx) / cols;
      const curG = gScore[cur], cz = cellZone[cur];

      hx = Math.abs(cx - goalCx); hy = Math.abs(cy - goalCy);
      const ch = hx > hy ? hx + (SQRT2 - 1) * hy : hy + (SQRT2 - 1) * hx;
      if (ch < bestH) { bestH = ch; bestNode = cur; }

      for (let d = 0; d < 8; d++) {
        const ox = DIR_X[d], oy = DIR_Y[d];
        const nx = cx + ox, ny = cy + oy;
        if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
        const nIdx = ny * cols + nx;
        if (closed[nIdx] === curStamp) continue;

        let cCost = cost[nIdx];
        if (cCost <= 0) continue;
        // Düşman bölgesinden kestirme geçip ölmeyi önle: kendi güvenli karasından dolanmayı tercih et!
        const nz = cellZone[nIdx];
        if (nz >= 0) {
          if (avoidZones) cCost += AVOID_COST[avoidZones[nz]];
          if (gates && nz !== cz && cz >= 0 && gates[cz * zoneN + nz]) continue; // karakolu ayakta duran bölgeden içeriye geçilmez
        }

        // Çapraz köşe kesmeyi önle (duvar/dağ köşesinden sızma sıfır!)
        if (ox !== 0 && oy !== 0 && (cost[cy * cols + nx] <= 0 || cost[ny * cols + cx] <= 0)) continue;

        const tentG = curG + DIR_LEN[d] * cCost;
        if (visited[nIdx] !== curStamp || tentG < gScore[nIdx]) {
          visited[nIdx] = curStamp;
          gScore[nIdx] = tentG;
          parent[nIdx] = cur;
          hx = Math.abs(nx - goalCx); hy = Math.abs(ny - goalCy);
          const f = tentG + (hx > hy ? hx + (SQRT2 - 1) * hy : hy + (SQRT2 - 1) * hx) * 1.04;
          let i = heapSize++;
          while (i > 0) {
            const p = (i - 1) >> 1;
            if (hF[p] <= f) break;
            hNodes[i] = hNodes[p]; hF[i] = hF[p];
            i = p;
          }
          hNodes[i] = nIdx; hF[i] = f;
        }
      }
    }
    cost[gcIdx] = gcCost;
    cost[scIdx] = scCost;
    this.work += expanded;

    // Pahalıya mal olan hedef işaretlenir: sıradaki asker haritayı yeniden taramaz (_field)
    if (expanded > FIELD_FROM && !this._isStaticBlockedIdx(gcIdx, lakesFrozen)) {
      const f = this._field(gcIdx, cost, avoidZones, gates, true);
      if (!found && heapSize === 0) f.alt = bestNode;
    }

    // Yolu geri çıkar
    let cur = found ? gc.idx : bestNode;
    let guard = 0;
    while (cur >= 0 && guard++ < 1500) {
      const cx = cur % cols;
      const cy = (cur - cx) / cols;
      out.push({ cx, cy, idx: cur });
      if (cur === sc.idx) break;
      cur = parent[cur];
    }
    out.reverse();
    return found;
  }

  /** Kara bağlantısı: links[a * zoneN + b] = 1 → a bölgesinden b'ye yürünerek geçilir (arada sıradağ, deniz ya da açık su yok) */
  zoneLinks(lakesFrozen = false) {
    const k = lakesFrozen ? 1 : 0;
    if (this._links[k]) return this._links[k];
    const n = this.zoneN, L = new Uint8Array(n * n), cols = this.cols;
    const join = (i, j) => {
      const a = this.cellZone[i], b = this.cellZone[j];
      if (a !== b && a >= 0 && b >= 0 && !this._isStaticBlockedIdx(j, lakesFrozen)) L[a * n + b] = L[b * n + a] = 1;
    };
    for (let i = 0; i < this.size; i++) {
      if (this._isStaticBlockedIdx(i, lakesFrozen)) continue;
      if (i % cols < cols - 1) join(i, i + 1);
      if (i + cols < this.size) join(i, i + cols);
    }
    return (this._links[k] = L);
  }

  /** Kapalı geçişlere (gates) uyarak başlangıç hücresinden hedef hücreye yürünebiliyor mu? */
  canReach(start, goal, cost, gates = null) {
    if (start === goal) return true;
    if (++this._stamp >= 0x7ffffff0) { this._closed.fill(0); this._visited.fill(0); this._stamp = 1; }
    const s = this._stamp, seen = this._visited, q = this._heapNodes, cols = this.cols, rows = this.rows, cellZone = this.cellZone, n = this.zoneN;
    let h = 0, t = 0;
    q[t++] = start; seen[start] = s;
    while (h < t) {
      const i = q[h++], x = i % cols, y = (i - x) / cols, z = cellZone[i];
      for (let d = 0; d < 4; d++) {
        const nx = x + DIR_X[d], ny = y + DIR_Y[d], j = ny * cols + nx;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || seen[j] === s) continue;
        if (j !== goal && cost[j] <= 0) continue;
        const w = cellZone[j];
        if (gates && w !== z && w >= 0 && z >= 0 && gates[z * n + w]) continue;
        if (j === goal) return true;
        seen[j] = s; q[t++] = j;
      }
    }
    return false;
  }

  /** A* En Kısa Yol + String-Pulling Yumuşatma. Döndürdüğü dizi: [{ wx, wy }, ...] */
  findPath(startWx, startWy, goalWx, goalWy, {
    teamId = null,
    lakesFrozen = false,
    allowBreach = true,
    isWild = false,
    maxExpansions = 16000,
    avoidZones = null,
    gates = null,
  } = {}) {
    const myTeamIdx = this._teamIdx(teamId);
    const sc = this.toCell(startWx, startWy);
    let gc = this.toCell(goalWx, goalWy);

    // Hedef hücre geçilemez arazideyse (göl/dağ/bina/duvar), en yakın temiz kenara çek
    if (this._cellCost(gc.idx, myTeamIdx, lakesFrozen, allowBreach, isWild, -1, sc.idx) === 0) {
      const near = this.findNearestWalkable(goalWx, goalWy, lakesFrozen, teamId, 14);
      gc = { cx: near.cx, cy: near.cy, idx: near.idx };
      goalWx = near.wx;
      goalWy = near.wy;
    }

    if (sc.idx === gc.idx) return [{ wx: goalWx, wy: goalWy }];

    // O(D) Hızlı Geniş Düz Hat Kontrolü: omuz payıyla arada engel ve düşman bölgesi yoksa doğrudan git!
    if (this.hasWideClearLine(startWx, startWy, goalWx, goalWy, 5.8, myTeamIdx, lakesFrozen, avoidZones, -1, gates)) {
      return [{ wx: goalWx, wy: goalWy }];
    }

    const cols = this.cols, rows = this.rows;
    const cost = this._costGrid(myTeamIdx, lakesFrozen, allowBreach, isWild);
    const rawCells = [];
    let found = false;

    // Bu hedef az önce pahalıya mal olduysa ortak alandan okunur (başlangıcı bina içinde kalan birim kendi aramasını yapar)
    let field = this._fields.length && cost[sc.idx] > 0 ? this._field(gc.idx, cost, avoidZones, gates, false) : null;
    if (field) {
      found = this._growField(field, sc.idx);
      if (!found && field.alt >= 0) {            // hedef kapalı: herkes ona en yakın ulaşılan yere gider
        field = this._field(field.alt, cost, avoidZones, gates, true);
        if (!this._growField(field, sc.idx)) field = null;
      } else if (!found) field = null;
      if (field) for (let c = sc.idx, guard = 0; c >= 0 && guard++ < 1500; c = field.next[c]) rawCells.push({ cx: c % cols, cy: (c / cols) | 0, idx: c });
    }
    if (!field) found = this._search(sc, gc, cost, avoidZones, gates, lakesFrozen, maxExpansions, rawCells);
    if (rawCells.length <= 1) return [{ wx: goalWx, wy: goalWy }];

    // Line-of-Sight String Pulling (Omuz paylı geniş görüş kontrolü: kapı ve sur köşelerine sürtünmez!)
    const smooth = [];
    let anchor = 0;
    while (anchor < rawCells.length - 1) {
      const aPt = anchor === 0
        ? { wx: startWx, wy: startWy }
        : this.cellCenter(rawCells[anchor].cx, rawCells[anchor].cy);
      let far = rawCells.length - 1;
      // Cezalı bölgenin içinden zaten geçiliyorsa orada da düz yürünür (yoksa rota hücre hücre zikzak kalır):
      // tarafsız bölgede her zaman, düşman bölgesinde yalnız ham yolun o bölgede kaldığı parçada
      const az = avoidZones ? this.cellZone[rawCells[anchor].idx] : -1;
      const pen = az >= 0 ? avoidZones[az] : 0;
      let runEnd = far;
      if (pen === 1 || pen === 3) { runEnd = anchor; while (runEnd < far && this.cellZone[rawCells[runEnd + 1].idx] === az) runEnd++; }
      while (far > anchor + 1) {
        const fPt = (far === rawCells.length - 1 && found)
          ? { wx: goalWx, wy: goalWy }
          : this.cellCenter(rawCells[far].cx, rawCells[far].cy);
        if (this.hasWideClearLine(aPt.wx, aPt.wy, fPt.wx, fPt.wy, 5.8, myTeamIdx, lakesFrozen, avoidZones, pen && far <= runEnd ? az : -1, gates)) {
          break;
        }
        far--;
      }
      const pt = rawCells[far];
      if (far === rawCells.length - 1 && found) {
        smooth.push({ wx: goalWx, wy: goalWy });
      } else {
        smooth.push(this.cellCenter(pt.cx, pt.cy));
      }
      anchor = far;
    }

    return smooth.length ? smooth : [{ wx: goalWx, wy: goalWy }];
  }
}

module.exports = { NavGrid, CELL, FLAG_OCEAN, FLAG_MOUNTAIN, FLAG_LAKE, FLAG_RIVER, FLAG_BRIDGE };
