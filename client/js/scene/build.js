// İnşa ve yıkım: ızgara, hayalet çizimler, akıllı sur, yerleştirme denetimi, yıkım kutusu. BlitzScene'in parçası: buradaki "this" sahnedir (scene.js birleştirir).
import { store, IS_MOBILE } from '../store.js';
import { iso, TW2 } from '../iso.js';
import { sfx } from '../sfx.js';
import { zoneLimitMessage, zoneLimitShort } from '../buildLimits.js';
import {
  WORLD_SCALE, ISO_ELLIPSE, MIN_BUILD_ZOOM, BOX_SVG, TIER_KIND, isCamp, campCells, ckey, gridLine4, pruneWallLumps,
  selectTowerBastions, cellCost,
} from './base.js';

export default {
  onToolChanged(tool) {
    this.cancelEdit();
    if (tool > 0 && store.mode === 'playing') this.showGrid(true);
    else { this.showGrid(false); this._clearGhost(); }
  },

  showGrid(on) {
    this.gridVisible = !!on;
    if (!this.gridGfx) return;
    if (!on) { this.gridGfx.clear().setVisible(false); return; }
    this._redrawGrid();
  },

  /** Sunucu NavGrid ile birebir dağ/göl arazi engeli kontrolü (inşa hayaleti anlık uyarısı için) */
  _isTerrainBlocked(wx, wy) {
    const c = store.continent;
    if (!c) return false;
    const lx = wx / WORLD_SCALE;
    const ly = wy / WORLD_SCALE;
    // Sunucunun Blender ızgarası (dağ + göl) varsa birebir onu kullan
    const tg = store.terrainGrid;
    if (tg?.blocked || tg?.mountain) {
      if (!store._terrainGridDec) {
        const unpack = (b64) => {
          const bin = atob(b64);
          const out = new Uint8Array(tg.cols * tg.rows);
          for (let i = 0; i < out.length; i++) out[i] = (bin.charCodeAt(i >> 3) >> (7 - (i & 7))) & 1;
          return out;
        };
        // blocked: sunucunun son engel katmanı (deniz, nehir, açılan geçitler dahil); eski paketlerde dağ + göl
        store._terrainGridDec = tg.blocked ? { b: unpack(tg.blocked) } : { m: unpack(tg.mountain), l: unpack(tg.lake) };
      }
      const cx = Math.max(0, Math.min(tg.cols - 1, Math.floor(lx / tg.cell)));
      const cy = Math.max(0, Math.min(tg.rows - 1, Math.floor(ly / tg.cell)));
      const i = cy * tg.cols + cx;
      if (store._terrainGridDec.b) return !!store._terrainGridDec.b[i];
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
  },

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
  },

  _clearGhost() {
    for (const o of this.ghostObjs) o.destroy();
    this.ghostObjs = [];
    this.ghostCostText?.setVisible(false);
  },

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
  },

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
  },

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
  },

  /** Sınır mıknatısı (<=1.8 hücre yapış, >2.8 hücre serbest bırak) + L-budama + kule 3-hücre burç seçimi */
  /** Noktanın en yakın bina ya da in gövdesine payı (sunucudaki _minPlazaStructMargin ile aynı; mantıksal birim) */
  _structMargin(lx, ly) {
    let min = Infinity;
    for (const s of store.structures || []) {
      if (s.hp <= 0 || store.players?.[s.ownerId]?.eliminated) continue;
      const camp = isCamp(s.code), q = iso(s.gx + (camp ? 0.5 : 0), s.gy + (camp ? 0.5 : 0));
      min = Math.min(min, Math.hypot(lx - q.x / WORLD_SCALE, ly - q.y / WORLD_SCALE) - (s.code === 99 ? 23 : camp ? 15.5 : 9.5));
    }
    for (const d of store.wolfDens || []) min = Math.min(min, Math.hypot(lx - d.wx, ly - d.wy) - (d.dead ? 18 : 22));
    return min - 0.1;   // in konumu 0,1 birime yuvarlanıp gelir: sınırda kırmızı, sunucunun reddedeceği yeşilden iyidir
  },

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
  },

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
      // Sunucu yükselmekte olan duvarı kuleye çevirmez ve tek emirde ilk 96 parçayı alır (handleBuildBatch)
      const busyWall = canUpgradeOwnWall && !!(store.structures || []).find((q) => q.id === exOcc.structId)?.ug;
      const tooMany = validList.length >= 96;
      const p = iso(gx, gy);
      const zid = this.hitTestZone(p.x, p.y);
      const hasAnchor = zid >= 0 && (store.structures || []).some((s) => s.ownerId === store.myPlayerId && s.zoneId === zid && (s.code === 99 || s.code === 17) && s.hp > 0);
      const inMine = zid >= 0 && store.zoneOwners[zid] === store.myPlayerId && hasAnchor;
      const blockedTerrain = inMine && this._isTerrainBlocked(p.x, p.y);
      const reqCastle = cost.reqCastle || 1;
      const castleOk = (me.castleLvl || 1) >= reqCastle;
      const afford = remG >= cost.gold && remW >= cost.wood;
      const good = inMine && !blockedTerrain && !busyWall && !tooMany && castleOk && afford;
      if (good) {
        remG -= cost.gold; remW -= cost.wood; validList.push([gx, gy]);
      } else {
        if (!inMine) lastReason = 'Kendi toprağına kur';
        else if (blockedTerrain) lastReason = 'Dağ/Göl üstü';
        else if (busyWall) lastReason = 'Duvar yükseliyor';
        else if (tooMany) lastReason = 'Bir seferde en çok 96 parça';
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
  },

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
  },

  _canPlaceCamp(ax, ay, code) {
    return this._checkCampPlace(ax, ay, code).ok;
  },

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
  },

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
    const onStruct = inMine && !blocked && this._structMargin(lx, ly) < 8;
    const good = inMine && !blocked && !onStruct && afford && !tooClose;
    const reason = !inMine ? 'Kendi toprağına dik'
      : blocked ? 'Kara üstüne dik'
      : onStruct ? 'Bina üstüne dikilemez'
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
  },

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
  },

  _isTouchPtr(p) {
    return p?.pointerType === 'touch' || (!!window.__IS_MOBILE_APP__ && p?.pointerType !== 'mouse');
  },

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
  },

  _clearHold() {
    this.holdState = null;
    this.holdRing?.clear().setVisible(false);
  },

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
  },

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
  },

  endEdit() {
    const e = this.edit;
    if (!e) return;
    // Parmak/fare dururken dünya değişmiş olabilir (kaynak bitti, yer doldu, bölge düştü): son karar bırakma anında verilir
    if (e.mode === 'camp') e.ok = this._drawCampGhost(e.at.x, e.at.y, e.code);
    else if (e.mode === 'banner') e.ok = this._drawBannerGhost(e.wx, e.wy);
    else if (e.mode === 'trap') e.ok = this._drawTrapGhost(e.wx, e.wy);
    else if (e.mode === 'draw' && e.cells.length) e.cells = this._drawWallGhost(e.cells, e.tier);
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
  },

  cancelEdit() {
    this.tetherG?.clear().setVisible(false);
    this.edit = null;
    this._clearGhost();
    if (!store.tool) this.showGrid(false);
  },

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
    const onStruct = inMine && !blocked && this._structMargin(lx, ly) < 5;
    const good = inMine && !blocked && !onStruct && afford && !full && !tooClose;
    const reason = !inMine ? 'Kendi toprağına kur'
      : blocked ? 'Kara üstüne kur'
      : onStruct ? 'Bina üstüne kurulamaz'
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
  },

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
  },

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
  },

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
  },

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
  },
};
