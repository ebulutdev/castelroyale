// Bölge sınırları, ad levhaları ve ittifak sancakları. BlitzScene'in parçası: buradaki "this" sahnedir (scene.js birleştirir).
import { store } from '../store.js';
import { WORLD_SCALE, ISO_ELLIPSE, edgeBox, hexToInt } from './base.js';

export default {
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
  },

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
  },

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
  },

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
  },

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
  },

  _isAllyOwner(ownerId) {
    if (!ownerId || ownerId === 'wild' || ownerId === store.myPlayerId) return false;
    const me = store.players?.[store.myPlayerId];
    const other = store.players?.[ownerId];
    return !!(me && other && me.teamId && me.teamId === other.teamId);
  },

  _isHostileOwner(ownerId) {
    if (!ownerId || ownerId === store.myPlayerId) return false;
    if (ownerId === 'wild') return true;
    return !this._isAllyOwner(ownerId);
  },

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
  },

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
  },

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
  },
};
