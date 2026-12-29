// Bölge sınırları, ad levhaları ve ittifak sancakları. BlitzScene'in parçası: buradaki "this" sahnedir (scene.js birleştirir).
import { store } from '../store.js';
import { WORLD_SCALE, hexToInt } from './base.js';
import { kenarlar, halkalar, parcala, kenarYolu, doldur, yumusakPoly } from './sinir.js';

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

const earcut = (P, delik) => Phaser.Geom.Polygon.Earcut(P, delik);

/** Kıtanın hiç değişmeyen sınır biçimi (maç başında bir kez): bölünmüş kenarlar ve her birinin yumuşak yolu */
function bicimKur(c) {
  const kenar = kenarlar(c, WORLD_SCALE);
  for (const e of kenar) e.yol = kenarYolu(e);
  return { c, kenar, sakli: new Map() };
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
  /** Sahipsiz bölgelerin arası: toprağa basılmış yumuşak koyu iz, üstünde parşömen renginde kesik çizgi. Maç boyunca değişmez.
   *  lobi: ana ekranın ve odanın arkasındaki kıta; orada sınır bilgi değil süstür, daha ince ve açıktır */
  _drawSubtleZoneEdges(kenar, lobi) {
    const ag = this.zoneEdgesGfx?.ag;
    if (!ag) return;
    ag.bosalt();
    ag.acik = 9; ag.donem = 15;
    for (const [renk, alfa, en, kesik] of lobi ? [[0x0a0d0c, 0.10, 5.0, 0], [0x0a0d0c, 0.20, 2.7, 0], [0xefe0b4, 0.40, 1.4, true]]
      : [[0x0a0d0c, 0.16, 6.4, 0], [0x0a0d0c, 0.34, 3.4, 0], [0xefe0b4, 0.62, 1.9, true]]) {
      ag.renk(renk, alfa);
      for (const e of kenar) if (e.b >= 0) ag.cizgi(e.yol, en, 0, null, 0, 0, kesik);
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
      else { this._bicim = bicimKur(c); this._kenarLobi = null; }
      const lobi = store.mode === 'landing' && !!store.showcase;
      if (lobi !== this._kenarLobi) { this._kenarLobi = lobi; this._drawSubtleZoneEdges(this._bicim.kenar, lobi); }
      this._sinirKur(this._bicim, ag);
      this._stratejiKur();
    }
    this._kiyiVurgusu();
  },

  /**
   * Krallığın toprağını saran yumuşak halkalar, komşuluk türüne göre dilimlenmiş. Siyasi durum değişince yalnız değişen krallık
   * yeniden kurulur. tür: 'kara' yabancı ya da sahipsiz, 'ortak' müttefikle ortak, 'kiyi' deniz.
   */
  _toprak(bicim, pid, own, pl) {
    const { kenar, sakli } = bicim, ekip = pl[pid].allianceId ? pl[pid].teamId : null, benim = (z) => own[z] === pid;
    const dost = (z) => { const o = own[z] && pl[own[z]]; return !!(ekip && o && o.id !== pid && o.teamId === ekip); };
    let imza = '';
    for (let z = 0; z < own.length; z++) if (benim(z)) imza += z + ','; else if (dost(z)) imza += '+' + z + ',';
    let t = sakli.get(pid);
    if (t?.imza === imza) return t;
    const H = halkalar(kenar, benim), tur = (i) => { const e = kenar[i]; return e.b < 0 ? 'kiyi' : dost(benim(e.a) ? e.b : e.a) ? 'ortak' : 'kara'; };
    t = { imza, dilim: H.flatMap((h) => parcala(h, tur)), dolgu: doldur(H, earcut), ic: kenar.filter((e) => e.b >= 0 && benim(e.a) && benim(e.b)) };
    sakli.set(pid, t);
    return t;
  },

  _sinirKur(bicim, ag) {
    const own = store.zoneOwners || [], pl = store.players || {}, { kenar } = bicim;
    const muhur = this._muhur = [], KOYU = 0x070a10;
    ag.oran = siyasiOran;
    ag.bosalt();
    const krallik = [];
    for (const pid in pl) if (pl[pid] && own.includes(pid)) krallik.push({ pid, p: pl[pid], col: hexToInt(pl[pid].color), t: this._toprak(bicim, pid, own, pl) });

    // 1) Uzak harita siyasi boyaması: çim kırılımını sıfırlayan koyu arduvaz + krallığın saf rengi (kırmızı/mor kahverengiye bulanmaz).
    //    Yakında (z ≥ 0,22) hiç yok: zemin dokusu korunur.
    for (const { pid, col, t } of krallik) {
      ag.renk(0x0d121a, 0, 0.42); ag.dolgu(t.dolgu);
      ag.renk(col, 0, pid === store.myPlayerId ? 0.50 : 0.46); ag.dolgu(t.dolgu);
    }

    // 2) İçe doğru sönen toprak ışıması ve çizginin yere düşen yumuşak gölgesi: hepsi çizgilerin altında kalır
    for (const { pid, col, t } of krallik) {
      const ben = pid === store.myPlayerId;
      ag.renk(0x050a11, 0, 0.28); for (const e of t.ic) ag.cizgi(e.yol, 1.1, 0);               // iç bölge dikişi: yalnız uzakta
      ag.renk(0xffffff, 0, 0.20); for (const e of t.ic) ag.cizgi(e.yol, 0.70, 0);
      for (const y of t.dilim) {
        const g = (y.tur === 'kiyi' ? 0.55 : y.tur === 'ortak' ? 0.4 : 1) * (ben ? 1 : 0.86);
        ag.isima(y, col, 0.8, 11, 0.56 * g, 0.24 * g, 0.12, 0.16);
        ag.isima(y, col, 11, 40, 0.24 * g, 0, 0.16, 0);
        ag.renk(KOYU, 0.20); ag.cizgi(y, (ben ? 4.8 : 4.2) + 6.4, 0, y.ic, 3.6, 150);
      }
    }

    // 3) Tok çizgi: koyu çerçeve + oyuncu renginde, kalınlığı elle çekilmiş gibi oynayan boya. Herkesinki kendi toprağına
    //    çekilidir: iki komşunun çizgisi yan yana durur, aralarında koyu bir oluk kalır.
    for (const { pid, p, col, t } of krallik) {
      const ben = pid === store.myPlayerId, pakt = !!(p.allianceId && p.allianceColor), pactCol = pakt ? hexToInt(p.allianceColor) : 0;
      for (const y of t.dilim) {
        const en = (ben ? 4.8 : 4.2) - (y.tur === 'kiyi' ? 0.6 : 0);
        if (!pakt || y.tur === 'ortak') {
          const e = y.tur === 'ortak' ? 2.7 : en, pay = y.tur === 'ortak' ? 4.6 : 1.5 + en / 2;
          ag.renk(KOYU, 0.78); ag.cizgi(y, e + 2.3, 0.6, y.ic, pay, 150);
          ag.renk(col, 0.97); ag.cizgi(y, e, 0.6, y.ic, pay, 150, 2);
          continue;
        }
        // İttifakın dış cephesi: dışta pakt rengi, içte krallığın kendi rengi, ikisi tek koyu çerçevede
        const d = 2.9, i = ben ? 2.9 : 2.5, pd = 1.4 + d / 2, pi = pd + d / 2 + 0.7 + i / 2;
        ag.renk(KOYU, 0.80); ag.cizgi(y, d + i + 3.0, 0.4, y.ic, (pd + pi) / 2, 170);
        ag.renk(pactCol, 1); ag.cizgi(y, d, 0.4, y.ic, pd, 170, 2);
        ag.renk(col, 0.98); ag.cizgi(y, i, 0, y.ic, pi, 170, 2);
      }
    }

    // 4) İki müttefikin arası: ortada kesikli dostluk hattı ve ortak mühür
    for (const { pid, p, t } of krallik) for (const y of t.dilim) {
      if (y.tur !== 'ortak' || !p.allianceColor) continue;
      const e = kenar[y.no], o = own[e.a] === pid ? own[e.b] : own[e.a], pactCol = hexToInt(p.allianceColor);
      if (pid > o) continue;                                                                    // hat iki krallığın ortak malı: bir kez çizilir
      ag.renk(KOYU, 0.70); ag.cizgi(y, 3.8, 0, null, 0, 0, true);
      ag.renk(pactCol, 0.98); ag.cizgi(y, 2.2, 0, null, 0, 0, true);
      if (muhur.some((m) => m.no === y.no)) continue;
      const k = e.yol.k, i = (e.yol.n >> 1) * 5;
      muhur.push({ no: y.no, wx: k[i], wy: k[i + 1], pactCol, colA: hexToInt(p.color), colB: hexToInt(pl[o].color) });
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
    const P = yumusakPoly(hz.poly, WORLD_SCALE);
    for (let i = 0; i < P.length; i += 2) if (i === 0) ov.moveTo(P[0], P[1]); else ov.lineTo(P[i], P[i + 1]);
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
          if (Math.abs(cx - hm.cx) < 105 * scale && Math.abs(cy - (hm.cy - (hm.kalk || 0))) < 44 * scale) cy = (hm.cy - (hm.kalk || 0)) + (cy < (hm.cy - (hm.kalk || 0)) ? -46 * scale : 46 * scale);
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
            if (Math.abs(x - hm.cx) < 105 * scale && Math.abs(y - (hm.cy - (hm.kalk || 0))) < 44 * scale) y = (hm.cy - (hm.kalk || 0)) + 46 * scale;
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
