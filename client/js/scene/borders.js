// Bölge sınırları, ad levhaları ve ittifak sancakları. BlitzScene'in parçası: buradaki "this" sahnedir (scene.js birleştirir).
import { store } from '../store.js';
import { WORLD_SCALE, ISO_ELLIPSE, hexToInt } from './base.js';

/** Uzak bakışta artan siyasi boyama: 0 yakın … 1 en uzak; kıyı seçiminde sabit */
const siyasiOran = (z) => (store.mode === 'landing' ? 0.24 : Math.min(1, Math.max(0, (0.22 - z) / 0.125)));

/** Dünya pikselindeki nokta dizisini çizgi ağının yoluna çevirir (gpu.js CizgiAgi): köşelerde gönyeli dikme, birikmiş boy */
function yolKur(P) {
  const n = P.length / 2, k = new Float32Array(n * 5), yol = { n, k, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  let boy = 0, ax = 0, ay = 0;                             // önceki parçanın dikmesi
  for (let i = 0; i < n; i++) {
    const x = P[i * 2], y = P[i * 2 + 1], o = i * 5;
    let bx = ax, by = ay, d = 0;
    if (i < n - 1) {
      const dx = P[i * 2 + 2] - x, dy = P[i * 2 + 3] - y;
      d = Math.sqrt(dx * dx + dy * dy);
      if (d > 1e-3) { bx = -dy / d; by = dx / d; }
    }
    if (i === 0) { ax = bx; ay = by; }
    let mx = ax + bx, my = ay + by;
    const m = Math.sqrt(mx * mx + my * my) || 1, uz = Math.min(2, 2 / m);
    mx = mx / m * uz; my = my / m * uz;
    k[o] = x; k[o + 1] = y; k[o + 2] = mx; k[o + 3] = my; k[o + 4] = boy;
    boy += d; ax = bx; ay = by;
    if (x < yol.x0) yol.x0 = x; if (x > yol.x1) yol.x1 = x;
    if (y < yol.y0) yol.y0 = y; if (y > yol.y1) yol.y1 = y;
  }
  return yol;
}

/** Yolun her noktasından bölge merkezine: birim yön ve içeri kaymanın üst sınırı */
function icKur(yol, zn) {
  const ic = new Float32Array(yol.n * 3);
  for (let i = 0; i < yol.n; i++) {
    const dx = zn.cx * WORLD_SCALE - yol.k[i * 5], dy = zn.cy * WORLD_SCALE - yol.k[i * 5 + 1], d = Math.sqrt(dx * dx + dy * dy);
    if (d > 1) { ic[i * 3] = dx / d; ic[i * 3 + 1] = dy / d; ic[i * 3 + 2] = d * 0.28; }
  }
  return ic;
}

/** Kıtanın hiç değişmeyen sınır biçimi: kenar yolları ve bölgelerin dolgu üçgenleri (maç başında bir kez) */
function bicimKur(c) {
  const kose = new Map();
  const koseNo = (x, y) => { const k = `${Math.round(x)},${Math.round(y)}`; if (!kose.has(k)) kose.set(k, kose.size); return kose.get(k); };
  const kenar = [];
  for (const e of c.edges) {
    if (!(e.path?.length > 1)) continue;
    const y = yolKur(e.path.flatMap((p) => [p[0] * WORLD_SCALE, p[1] * WORLD_SCALE])), s = e.path[e.path.length - 1];
    y.a = e.zoneA; y.b = e.zoneB;
    y.icA = icKur(y, c.zones[e.zoneA]);
    y.icB = e.zoneB >= 0 ? icKur(y, c.zones[e.zoneB]) : null;
    y.uc0 = koseNo(e.path[0][0], e.path[0][1]); y.uc1 = koseNo(s[0], s[1]);
    kenar.push(y);
  }
  const dolgu = c.zones.map((z) => {
    const duz = z.poly.flatMap((p) => [p[0] * WORLD_SCALE, p[1] * WORLD_SCALE]), u = Phaser.Geom.Polygon.Earcut(duz);
    const t = new Float32Array(u.length * 2);
    for (let i = 0; i < u.length; i++) { t[i * 2] = duz[u[i] * 2]; t[i * 2 + 1] = duz[u[i] * 2 + 1]; }
    return t;
  });
  return { c, kenar, dolgu, koseGoren: new Int32Array(kose.size) };
}

function ayniBicim(a, b) {
  if (a === b) return true;
  if (a.edges.length !== b.edges.length || a.zones.length !== b.zones.length) return false;
  for (let i = 0; i < a.edges.length; i++) {
    const p = a.edges[i], q = b.edges[i];
    if (p.zoneA !== q.zoneA || p.zoneB !== q.zoneB || p.path.length !== q.path.length || p.path[0][0] !== q.path[0][0] || p.path[0][1] !== q.path[0][1]) return false;
  }
  return true;
}

export default {
  /** Bölgeler arası çift katmanlı gravür çizgi: oyuk koyu gölge + ince sıcak parşömen ışıltısı. Maç boyunca değişmez. */
  _drawSubtleZoneEdges(kenar) {
    const ag = this.zoneEdgesGfx?.ag;
    if (!ag) return;
    ag.bosalt();
    ag.acik = 9.5; ag.donem = 17;
    ag.renk(0x061018, 0.24);
    for (const y of kenar) if (y.b >= 0) ag.cizgi(y, 1.35, 0, null, 0, 0, true);
    // 0,7 birim sağa ve aşağı kaydırılmış kenar parıltısı (kabartmalı harita çizgisi)
    ag.renk(0xf4e8c8, 0.14);
    for (const y of kenar) {
      if (y.b < 0) continue;
      const kay = new Float32Array(y.n * 3);
      for (let i = 0; i < kay.length; i += 3) { kay[i] = kay[i + 1] = 1; kay[i + 2] = 100; }
      ag.cizgi(y, 0.72, 0, kay, 0.7, 100, true);
    }
  },

  /** Krallığın topraklarının ağırlık merkezine en yakın kendi bölgesi (etiket düşman cebine düşmesin). Siyasi durum değişince yenilenir. */
  _computeEmpireCenter(pid) {
    const sakli = this._merkez || (this._merkez = new Map());
    let m = sakli.get(pid);
    if (m) return m;
    const c = store.continent, p = store.players?.[pid];
    if (!c?.zones || !p) return { wx: 0, wy: 0, count: 0, zoneId: 0 };
    const own = store.zoneOwners || [], zones = c.zones;
    let n = 0, sx = 0, sy = 0, ilk = null;
    for (let i = 0; i < zones.length; i++) if (own[i] === pid) { n++; sx += zones[i].cx; sy += zones[i].cy; ilk = ilk || zones[i]; }
    let z = zones[p.homeZoneId] || ilk || zones[0];
    if (n > 1) {
      let en = Infinity;
      for (let i = 0; i < zones.length; i++) {
        if (own[i] !== pid) continue;
        const d = (zones[i].cx - sx / n) ** 2 + (zones[i].cy - sy / n) ** 2;
        if (d < en) { en = d; z = zones[i]; }
      }
    }
    m = { wx: z.cx * WORLD_SCALE, wy: z.cy * WORLD_SCALE, count: n || 1, zoneId: z.id };
    sakli.set(pid, m);
    return m;
  },

  /** Sınırların görünüşünü belirleyen durum (sahipler, ittifaklar, lider) son çizimden beri değişti mi. Bellek ayırmaz. */
  _siyasetDegisti() {
    const S = this._siyaset || (this._siyaset = []), own = store.zoneOwners || [], pl = store.players;
    let i = 0, fark = false;
    const n = own.length;
    if (S[i] !== store.continent) { S[i] = store.continent; fark = true; } i++;
    if (S[i] !== store.leaderId) { S[i] = store.leaderId; fark = true; } i++;
    if (S[i] !== store.myPlayerId) { S[i] = store.myPlayerId; fark = true; } i++;
    for (let z = 0; z < n; z++, i++) if (S[i] !== own[z]) { S[i] = own[z]; fark = true; }
    for (const pid in pl) {
      const p = pl[pid];
      if (!p) continue;
      if (S[i] !== pid) { S[i] = pid; fark = true; } i++;
      if (S[i] !== p.teamId) { S[i] = p.teamId; fark = true; } i++;
      if (S[i] !== p.allianceId) { S[i] = p.allianceId; fark = true; } i++;
      if (S[i] !== p.allianceColor) { S[i] = p.allianceColor; fark = true; } i++;
      if (S[i] !== p.color) { S[i] = p.color; fark = true; } i++;
      if (S[i] !== !!p.eliminated) { S[i] = !!p.eliminated; fark = true; } i++;
    }
    if (S.length !== i) { S.length = i; fark = true; }
    return fark;
  },

  /**
   * Hanedan ve ittifak sınırları. Ağ yalnız siyasi durum değişince kurulur; kalınlık (her yakınlıkta ~2 ekran pikseli), içe kayma
   * ve uzak bakış boyaması ekran kartında hesaplanır, ekran dışındaki kenar çizilmez (gpu.js pisir).
   */
  redrawBorders(force = false) {
    const c = store.continent, ag = this.tacticalBorderGfx?.ag;
    if (!c || !ag) return;
    if (this._siyasetDegisti() || force) {
      this._merkez?.clear();
      this._siyasetSurum = (this._siyasetSurum || 0) + 1;
      if (this._bicim && ayniBicim(this._bicim.c, c)) this._bicim.c = c;   // kıyı seçiminden maça geçiş: aynı harita, yeni nesne
      else { this._bicim = bicimKur(c); this._drawSubtleZoneEdges(this._bicim.kenar); }
      this._sinirKur(this._bicim, ag);
      this._stratejiKur();
    }
    this._kiyiVurgusu();
  },

  _sinirKur({ kenar, dolgu, koseGoren }, ag) {
    const own = store.zoneOwners, sahip = (z) => (z >= 0 ? own[z] || null : null), pl = store.players || {};
    const muhur = this._muhur = [];
    ag.oran = siyasiOran;
    ag.bosalt();
    // 1) Uzak harita siyasi boyaması: çim kırılımını sıfırlayan koyu arduvaz + krallığın saf rengi (kırmızı/mor kahverengiye bulanmaz).
    //    Yakında (z ≥ 0,22) hiç yok: zemin dokusu korunur. Çatışan bölge ayrıca boyanmaz.
    for (let z = 0; z < dolgu.length; z++) {
      const p = pl[own[z]];
      if (!p) continue;
      ag.renk(0x0d121a, 0, 0.60); ag.dolgu(dolgu[z]);
      ag.renk(hexToInt(p.color), 0, own[z] === store.myPlayerId ? 0.62 : 0.58); ag.dolgu(dolgu[z]);
    }
    koseGoren.fill(-1);
    let sira = 0;
    for (const pid in pl) {
      const player = pl[pid];
      if (!player) continue;
      sira++;
      const col = hexToInt(player.color), pakt = !!(player.allianceId && player.allianceColor), pactCol = pakt ? hexToInt(player.allianceColor) : 0;
      const isMe = pid === store.myPlayerId, yakin = isMe || this._isAllyOwner(pid), isLeader = pid === store.leaderId;
      const kara = [], kiyi = [], icKenar = [];
      for (const y of kenar) {
        const a = sahip(y.a) === pid, b = sahip(y.b) === pid;
        if (a && b) icKenar.push(y);
        else if (a || b) (y.b < 0 ? kiyi : kara).push(y);
      }
      if (!kara.length && !kiyi.length) continue;
      const ic = (y) => (sahip(y.a) === pid ? y.icA : y.icB);
      const hepsi = (l, en, enEk, uc = true) => { for (const y of l) ag.cizgi(y, en, enEk, null, 0, 0, false, uc); };
      const iceri = (l, en, pay, sinir) => { for (const y of l) ag.cizgi(y, en, 0, ic(y), pay, sinir); };

      // Kendi iç bölge dikişleri: yalnız uzakta, eyalet çizgisi
      ag.renk(0x050a11, 0, 0.28); hepsi(icKenar, 1.1, 0, false);
      ag.renk(0xffffff, 0, 0.20); hepsi(icKenar, 0.70, 0, false);
      // İmparatorluğun dış çevresi boyunca iç kenar renk yastığı
      ag.renk(col, 0.08, 0.34); iceri(kara, 10.5, 5.2, 150); iceri(kiyi, 10.5, 5.2, 150);

      // 2) Okyanus kıyısı: ittifaktaysa dışta pakt rengi, içte kendi rengi
      if (pakt) {
        ag.renk(0x04080f, 0.72); hepsi(kiyi, 4.8, 0);
        ag.renk(pactCol, 0.96); hepsi(kiyi, 2.4, 0);
        ag.renk(col, 0.94); iceri(kiyi, 2.0, 5.4, 145);
      } else {
        ag.renk(0x04080f, 0.65); hepsi(kiyi, 3.8, 0);
        ag.renk(col, 0.96); hepsi(kiyi, 1.65, 0.75);
      }

      // 3) Kara sınırı: ittifakın dış cephesi pakt rengiyle, iki müttefikin arası kesikli dostluk hattı ve ortak mühürle
      if (pakt) {
        const dis = [], ortakK = [];
        for (const y of kara) {
          const o = pl[sahip(sahip(y.a) === pid ? y.b : y.a)];
          (o && o.id !== pid && o.teamId === player.teamId ? ortakK : dis).push(y);
        }
        ag.renk(pactCol, 0.24, 0.12); hepsi(dis, yakin ? 9.5 : 8.2, 0, false);
        ag.renk(0x04080f, 0.84); hepsi(dis, yakin ? 5.6 : 4.8, 0);
        ag.renk(pactCol, 1); hepsi(dis, yakin ? 3.1 : 2.65, 0);
        ag.renk(0x04080f, 0.76); iceri(dis, isMe ? 4.2 : 3.6, 6.4, 180);
        ag.renk(col, 0.98); iceri(dis, isMe ? 2.45 : 2.15, 6.4, 180);

        ag.renk(col, 0.92); iceri(ortakK, 2.0, 4.6, 130);
        for (const y of ortakK) {
          const oteki = sahip(y.a) === pid ? sahip(y.b) : sahip(y.a);
          if (pid >= oteki) continue;
          ag.renk(0x04080f, 0.70); ag.cizgi(y, 3.8, 0, null, 0, 0, true);
          ag.renk(pactCol, 0.98); ag.cizgi(y, 2.2, 0, null, 0, 0, true);
          const o = (y.n >> 1) * 5;
          muhur.push({ wx: y.k[o], wy: y.k[o + 1], pactCol, colA: col, colB: hexToInt(pl[oteki]?.color) });
        }
      } else {
        // Koyu dış çerçeve iki komşu rengi keskin ayırır
        const en = isMe ? 2.55 : 2.15;
        ag.renk(0x04080f, 0.80); hepsi(kara, en + 2.4, 0.75);
        ag.renk(col, 1); hepsi(kara, en, 0.75);
      }

      // 4) Sınır köşe mühürleri (izometrik elips)
      const r = yakin ? 3.6 : 2.9, cerceve = pakt ? pactCol : isMe || isLeader ? 0xd8b366 : col;
      const tas = (y, no, o) => {
        if (koseGoren[no] === sira) return;
        koseGoren[no] = sira;
        ag.renk(pakt ? col : 0x162330, 0.95); ag.daire(y.k[o], y.k[o + 1], r, ISO_ELLIPSE);
        ag.renk(cerceve, 0.98); ag.halka(y.k[o], y.k[o + 1], r, 1.25, ISO_ELLIPSE);
      };
      for (const y of kara) { tas(y, y.uc0, 0); tas(y, y.uc1, (y.n - 1) * 5); }
    }
  },

  /** Stratejik ittifak katmanı (yalnız uzak harita): ortak sınırların ortasında çift renkli mühür, müttefik krallıkların arasında yay */
  _stratejiKur() {
    const ag = this.strategicBorderGfx?.ag;
    if (!ag) return;
    ag.oran = siyasiOran;
    ag.bosalt();
    for (const m of this._muhur) {
      ag.renk(0x09131e, 0, 0.92); ag.daire(m.wx, m.wy, 6.8);
      ag.renk(m.colA, 0, 0.95); ag.daire(m.wx, m.wy, 5.4, 1, 4, 12);
      ag.renk(m.colB, 0, 0.95); ag.daire(m.wx, m.wy, 5.4, 1, 12, 20);
      ag.renk(m.pactCol, 0, 0.98); ag.halka(m.wx, m.wy, 6, 1.8);
    }
    for (const aly of store.alliances || []) {
      const uye = (aly.members || []).filter((id) => store.players?.[id] && !store.players[id].eliminated).map((id) => this._computeEmpireCenter(id));
      if (uye.length < 2) continue;
      const renk = hexToInt(aly.color || '#5effd8');
      for (let i = 0; i < (uye.length === 2 ? 1 : uye.length); i++) {
        const a = uye[i], b = uye[(i + 1) % uye.length];
        const mx = (a.wx + b.wx) / 2, my = (a.wy + b.wy) / 2 - Math.min(420, Math.hypot(b.wx - a.wx, b.wy - a.wy) * 0.14);
        for (let s = 0; s < 18; s += 2) {
          const P = [];
          for (const t of [s / 18, (s + 1) / 18]) P.push((1 - t) ** 2 * a.wx + 2 * (1 - t) * t * mx + t * t * b.wx, (1 - t) ** 2 * a.wy + 2 * (1 - t) * t * my + t * t * b.wy);
          const y = yolKur(P);
          ag.renk(0x050c14, 0, 0.42); ag.cizgi(y, 3.6, 0);
          ag.renk(renk, 0, 0.78); ag.cizgi(y, 2.1, 0);
        }
      }
    }
  },

  /** Kıyı seçiminde imlecin altındaki boş başlangıç kıyısı */
  _kiyiVurgusu() {
    const ov = this.overlayGfx, c = store.continent;
    if (!ov) return;
    const hz = store.mode === 'landing' && this.hoverZoneId >= 0 ? c.zones[this.hoverZoneId] : null;
    const zid = hz?.isSpawn && store.slots[hz.spawnSlot] === null ? hz.id : -1;
    const px = Phaser.Math.Clamp(1 / this.cameras.main.zoom, 1.2, 44);
    if (zid === this._vurgu && (zid < 0 || Math.abs(px / this._vurguPx - 1) < 0.08)) return;
    this._vurgu = zid; this._vurguPx = px;
    ov.clear();
    if (zid < 0) return;
    ov.fillStyle(0xe8c36e, 0.14).lineStyle(2.0 * px, 0xf2cf78, 0.64).beginPath();
    for (let i = 0; i < hz.poly.length; i++) {
      const x = hz.poly[i][0] * WORLD_SCALE, y = hz.poly[i][1] * WORLD_SCALE;
      if (i === 0) ov.moveTo(x, y); else ov.lineTo(x, y);
    }
    ov.closePath().fillPath().strokePath();
  },

  _drawNameplate(slotObj, labelText, shieldColorInt, isLeader, isMe, isOpen, pactColorInt = null, isMyAlly = false) {
    const key = `${labelText}|${shieldColorInt}|${isLeader}|${isMe}|${isOpen}|${pactColorInt || 0}|${isMyAlly}`;
    if (slotObj.lastKey === key) return;
    slotObj.lastKey = key;

    const yaziRengi = isOpen ? '#8bf2d2' : isMe ? '#fce39c' : isMyAlly ? '#a7f3d0' : '#f4ecd8';
    if (slotObj.txt.style.color !== yaziRengi) slotObj.txt.setColor(yaziRengi);   // her yazım metni baştan çizer
    slotObj.txt.setText(labelText);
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

    if (slotObj.txt.style.color !== '#fff8dc') slotObj.txt.setColor('#fff8dc');
    slotObj.txt.setText(`${pactName} · ${memberCount}/3`);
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
    const z = this.cameras.main.zoom, etiket = this.allianceLabels;
    const alliances = store.mode === 'playing' && z < 0.175 ? store.alliances || [] : [];
    const scale = Phaser.Math.Clamp(0.62 / Math.max(0.020, z), 0.82, 20);
    const alpha = Phaser.Math.Clamp((0.175 - z) / 0.055, 0, 1);

    let i = 0;
    for (let a = 0; a < alliances.length && i < etiket.length; a++) {
      const aly = alliances[a], members = aly.members;
      let n = 0, cx = 0, cy = 0;
      for (let k = 0; Array.isArray(members) && k < members.length; k++) {
        const p = store.players?.[members[k]];
        if (!p || p.eliminated) continue;
        const ec = this._computeEmpireCenter(p.id);
        n++; cx += ec.wx; cy += ec.wy;
      }
      if (n < 2) continue;
      cx /= n; cy = cy / n - 185;

      // Krallık etiketleri, ordu kalkanları ve diğer pakt sancaklarıyla çakışmayı önle
      const sepX = 168 * scale, sepY = 35 * scale, hits = this._armyMarkerHits;
      for (let pass = 0; pass < 3; pass++) {
        for (let s = 0; s < this.slotLabels.length; s++) {
          const sl = this.slotLabels[s]?.cont;
          if (sl?.visible && Math.abs(cx - sl.x) < sepX && Math.abs(cy - sl.y) < sepY) cy = sl.y + (cy <= sl.y ? -sepY : sepY);
        }
        for (let j = 0; j < i; j++) {
          const prev = etiket[j]?.cont;
          if (prev?.visible && Math.abs(cx - prev.x) < sepX && Math.abs(cy - prev.y) < sepY) cy = prev.y + (cy <= prev.y ? -sepY : sepY);
        }
        for (let h = 0; hits && h < hits.length; h++) {
          const hm = hits[h];
          if (Math.abs(cx - hm.cx) < 105 * scale && Math.abs(cy - hm.cy) < 32 * scale) cy = hm.cy + (cy < hm.cy ? -33 * scale : 33 * scale);
        }
      }

      const slot = etiket[i++];
      if (!slot?.cont) continue;
      // Levha yalnız içerik değişince çizilir
      const surum = this._siyasetSurum;
      if (slot.aly !== aly.id || slot.surum !== surum || slot.lastKey === '') {
        slot.aly = aly.id; slot.surum = surum;
        const canli = members.map((id) => store.players?.[id]).filter((p) => p && !p.eliminated);
        this._drawAllianceCrestPlate(slot, aly.name || 'İttifak', hexToInt(aly.color || '#38f9d7'), canli.map((m) => hexToInt(m.color)), canli.length);
      }
      slot.cont.setPosition(cx, cy).setScale(scale).setAlpha(alpha).setVisible(alpha > 0.02);
    }
    for (; i < etiket.length; i++) etiket[i]?.cont?.setVisible(false);
  },

  /** Krallık ad levhaları: kıyı seçiminde ve uzak bakışta görünür, yakında gizlidir */
  _syncSlotLabels() {
    const c = store.continent;
    if (!c) return;
    const z = this.cameras.main.zoom, playing = store.mode === 'playing', n = this.slotLabels.length;
    const acik = !playing || z < 0.20, isStrategic = playing && z < 0.175;
    if (acik || this._etiketAcik !== false) {
      this._etiketAcik = acik;
      const scale = Phaser.Math.Clamp(0.66 / Math.max(0.020, z), 0.82, 22);
      const alpha = playing ? Phaser.Math.Clamp((0.20 - z) / 0.07, 0, 1) : 1;
      for (let s = 0; s < n; s++) {
        const lbl = this.slotLabels[s], pid = store.slots[s], homeZ = c.zones[c.spawnZoneIds[s]];   // bu haritada olmayan yuva (2/3/6 kişilik): homeZ yok
        if (!lbl?.cont) continue;
        const p = pid && homeZ ? store.players[pid] : null;
        if (!acik || !p || p.eliminated) { lbl.cont.setVisible(false); continue; }
        const emp = isStrategic ? this._computeEmpireCenter(pid) : null, hits = this._armyMarkerHits;
        const x = emp ? emp.wx : homeZ.cx * WORLD_SCALE;
        let y = (emp ? emp.wy : homeZ.cy * WORLD_SCALE) + 260;
        for (let pass = 0; pass < 2 && emp; pass++) {
          for (let h = 0; hits && h < hits.length; h++) {
            const hm = hits[h];
            if (Math.abs(x - hm.cx) < 105 * scale && Math.abs(y - hm.cy) < 31 * scale) y = hm.cy + 33 * scale;
          }
        }
        this._levhaYaz(s);
        lbl.cont.setPosition(x, y).setScale(scale).setAlpha(alpha).setVisible(true);
      }
    } else if (performance.now() - (this._etiketT || 0) > 250) {
      // Yakında levhalar gizli: yazıları sırayla (saniyede dört) güncel tutulur ki uzaklaşınca hepsi aynı karede çizilmesin
      this._etiketT = performance.now();
      this._etiketSira = ((this._etiketSira || 0) + 1) % n;
      this._levhaYaz(this._etiketSira);
    }
    this._syncAllianceBanners();
  },

  /** Levhanın yazısını ve çerçevesini, gösterdiği değerlerden biri değiştiyse yeniden çizer */
  _levhaYaz(s) {
    const lbl = this.slotLabels[s], pid = store.slots[s], p = pid && store.players[pid];
    if (!lbl?.cont || !p || p.eliminated) return;
    const isMe = pid === store.myPlayerId, isMyAlly = this._isAllyOwner(pid), isLeader = pid === store.leaderId, playing = store.mode === 'playing';
    const bolge = playing ? this._computeEmpireCenter(pid).count : 0, ordu = playing && isMyAlly ? p.army ?? 0 : -1;
    const pact = p.allianceId && p.allianceColor ? p.allianceColor : null;
    if (lbl.lastKey && lbl.pid === pid && lbl.ad === p.nickname && lbl.bolge === bolge && lbl.ordu === ordu && lbl.pact === pact && lbl.renk === p.color && lbl.lider === isLeader && lbl.ben === isMe) return;
    lbl.pid = pid; lbl.ad = p.nickname; lbl.bolge = bolge; lbl.ordu = ordu; lbl.pact = pact; lbl.renk = p.color; lbl.lider = isLeader; lbl.ben = isMe;
    const baslik = ordu >= 0 ? `${p.nickname} · ${bolge}B · ${ordu}` : bolge >= 2 ? `${p.nickname} · ${bolge} Bölge` : p.nickname;
    this._drawNameplate(lbl, baslik, hexToInt(p.color), isLeader, isMe, false, pact ? hexToInt(pact) : null, isMyAlly);
  },
};
