// Kule İttifakı — SAVAŞ SİSİ: rakip yarı sahayı örten 3B diorama bulut yastıkları
//
// Bulut görselleri Blender'da metaball + mat kil/subsurface yüzey olarak render edilir (art/world/clouds.py):
// gürültüsüz, konturlu değil, binalarla aynı güneş ve kamera. Rakip yarı, sunucudaki server/fog.js ile AYNI
// 12 parçaya bölünür (u = x − y yatay, v = x + y dikey). Parça başına üç sade katman (~60 görsel toplam):
//   gölge – yalnız nehir kıyısı parçalarında, kuzey çimen şeridine düşen hafif bulut gölgesi (nehir ve
//           köprüler temiz kalır)
//   örtü  – parça başına tek, kenarları yumuşak krem sis örtüsü: yastık aralarından rakip zemini sızmaz
//   yastık– 4–6 büyük 3B bulut yastığı; parça kenarlarından komşuya taşarak doğal boğumlu kıyı verir
// + rakip kulesinin parçasında (7) yarı saydam altın kule mührü: bulut altındaki dizilişi ele vermez ama
//   "rakip kale burada" hedefini gösterir; parça açılınca büyüyüp silinir.
// Açılma: yastıklar 0.85 sn'de rüzgârla iki yana perde gibi aralanıp yassılaşarak erir, örtü çözülür.
// İzci sınırda gözetlerken önündeki yastıklar ilerlemeyle birlikte geri itilir ve incelir (setScoutPeek).
import { TW2, TH2 } from './iso.js';

const COLS = [[-24, -8], [-8, 8], [8, 24]];
const ROWS = [[-32, -8.5], [-8.5, 6], [6, 20.5], [20.5, 34.75]];
export const TOWER_PATCH = 7;
export const FOG_DEPTH = 4300; // birimlerin, okların, can çubuklarının üstünde; seçim arayüzünün altında
const RIVER_V = 34.75;
const BRIDGE_X = [-10 * TW2, 10 * TW2]; // köprülerin kuzey çıkışları (u = ±10)
const VEIL_TINT = 0xeae6dc; // yastıkların fildişi tonuyla aynı aile, bir tık koyu: aralar derin görünür
const VEIL_SOLID = 0.84; // örtü dokusunun opak iç oranı (kenarlarda %8 yumuşak geçiş)

/** Bakış çerçevesindeki (x, y) noktasının parçası (yoksa -1); sunucudaki patchAt ile aynı. */
export function patchAt(x, y) {
  const u = x - y;
  const v = x + y;
  for (let r = 0; r < ROWS.length; r++) {
    if (v < ROWS[r][0] || v >= ROWS[r][1]) continue;
    for (let c = 0; c < COLS.length; c++) if (u >= COLS[c][0] && u < COLS[c][1]) return r * 3 + c;
  }
  return -1;
}

export function patchRects() {
  const out = [];
  for (const [v0, v1] of ROWS) for (const [u0, u1] of COLS) out.push({ u0, u1, v0, v1 });
  return out;
}

export class FogLayer {
  static preload(scene, manifest) {
    (manifest.clouds || []).forEach((c, i) => scene.load.image('cloud_' + i, c.file));
  }

  constructor(scene, manifest) {
    this.scene = scene;
    const list = manifest.clouds || [];
    this.keys = list.map((c, i) => (c.kind === 'wisp' ? -1 : i)).filter((i) => i >= 0);
    this.makeTextures();
    this.root = scene.add.container(0, 0).setDepth(FOG_DEPTH);
    this.shadowL = scene.add.container(0, 0);
    this.veilL = scene.add.container(0, 0);
    this.puffL = scene.add.container(0, 0);
    this.sealL = scene.add.container(0, 0);
    this.root.add([this.shadowL, this.veilL, this.puffL, this.sealL]);

    this.peeks = new Map(); // scoutId -> { patch, prog, lx, ly }
    this.patches = patchRects().map((r, i) => this.buildPatch(r, i));
    this.puffL.list.sort((a, b) => a.by - b.by); // arkadaki yastık önce çizilir
    this.open = new Set();
    this.layoutVeils(false);
    this.known = false; // ilk durum geldi mi (ilk açık parçalar animasyonsuz)
    this.shown = false; // sinematik bitti, bulutlar yerinde
    this.root.setVisible(false);
  }

  /** 'fogblob': yuvarlak yumuşak leke (kıyı gölgesi). 'fogveil': kenarları yumuşak dolu dikdörtgen (örtü). */
  makeTextures() {
    const T = this.scene.textures;
    if (!T.exists('fogblob')) {
      const n = 128;
      const tex = T.createCanvas('fogblob', n, n);
      const g = tex.getContext();
      const grd = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
      grd.addColorStop(0, 'rgba(255,255,255,1)');
      grd.addColorStop(0.5, 'rgba(255,255,255,0.75)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, n, n);
      tex.refresh();
    }
    if (!T.exists('fogveil')) {
      // piksel piksel yuvarlatılmış kutu mesafesi: canvas filter: blur() iOS Safari'de yok
      const n = 128;
      const tex = T.createCanvas('fogveil', n, n);
      const g = tex.getContext();
      const img = g.createImageData(n, n);
      const half = (n / 2) * VEIL_SOLID;
      const soft = (n / 2) * (1 - VEIL_SOLID);
      const rad = soft * 1.5;
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const qx = Math.abs(x + 0.5 - n / 2) - (half - rad);
          const qy = Math.abs(y + 0.5 - n / 2) - (half - rad);
          const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rad;
          const t = Math.min(1, Math.max(0, 1 - d / soft));
          const a = t * t * (3 - 2 * t);
          const o = (y * n + x) * 4;
          img.data[o] = img.data[o + 1] = img.data[o + 2] = 255;
          img.data[o + 3] = Math.round(a * 255);
        }
      }
      g.putImageData(img, 0, 0);
      tex.refresh();
    }
  }

  buildPatch(r, i) {
    const S = this.scene;
    const x0 = r.u0 * TW2;
    const x1 = r.u1 * TW2;
    const y0 = r.v0 * TH2;
    const y1 = r.v1 * TH2;
    const w = x1 - x0;
    const h = y1 - y0;
    const row = Math.floor(i / 3);
    const col = i % 3;
    const p = { i, r, row, col, x0, x1, y0, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, items: [] };
    const rnd = mulberry(1400 + i * 97);
    const edge = r.v1 === RIVER_V;

    // 1) Kıyı gölgesi: yalnız kuzey çimen şeridinde; nehrin ve köprülerin üstü temiz kalır
    if (edge) {
      for (let x = x0 + 70; x <= x1 - 40; x += 150) {
        const sh = S.add.image(x + (rnd() - 0.5) * 40, y1 - 12, 'fogblob')
          .setScale(2.4 + rnd() * 0.5, 0.42)
          .setTint(0x6f8466)
          .setAlpha(0.24)
          .setBlendMode(Phaser.BlendModes.MULTIPLY);
        this.shadowL.add(sh);
        p.items.push(this.item(sh, 'shadow'));
      }
    }

    // 2) Örtü: boyutu layoutVeils() ayarlar. Komşu kapalıyken örtüler üst üste biner (bulut kütlesinde
    //    delik yok); komşu açılınca o kenar parçanın içine çekilir ve kıyıyı yastıklar çizer (düz krem duvar
    //    yok). Aralardan görünen yalnız çimendir: rakip yapı/askerleri bulut maskesiyle zaten gizli.
    const veil = S.add.image(p.cx, p.cy, 'fogveil').setTint(VEIL_TINT);
    this.veilL.add(veil);
    p.veil = this.item(veil, 'veil');
    p.items.push(p.veil);

    // 3) Yastıklar: 2 sütun × (yüksekliğe göre 2–3) sıra, ~470 px genişlik; dört kenardan komşuya taşar
    if (this.keys.length) {
      const rows = Math.max(2, Math.round(h / 260));
      for (let ry = 0; ry < rows; ry++) {
        const last = edge && ry === rows - 1;
        const across = last ? [0.17, 0.5, 0.83] : [0.22, 0.78]; // kıyı rafı: 3 küçük yastık, aralıksız
        for (const fx of across) {
          const px = x0 + w * fx + (rnd() - 0.5) * (last ? 30 : 50); // kenarlardan ~60 px taşar
          let py = y0 + h * ((ry + 0.62) / rows) + (rnd() - 0.5) * 30; // origin 0.62: alt kenar da yastıkla biter
          if (last) {
            py = y1 - 112 + (rnd() - 0.5) * 12; // kuzey kıyısına oturan bulut rafı: nehrin üstüne sarkmaz
            // köprü çıkışlarında 24 px yukarı kavis: iki ahşap köprü de tam ve net görünür
            for (const bx of BRIDGE_X) if (Math.abs(px - bx) < 150) py -= 24;
          }
          const sc = last ? 0.68 + rnd() * 0.1 : 0.9 + rnd() * 0.2;
          const k = this.keys[Math.floor(rnd() * this.keys.length)];
          const c = S.add.image(px, py, 'cloud_' + k)
            .setOrigin(0.5, 0.62)
            .setScale(sc)
            .setFlipX(rnd() < 0.5);
          c.by = py;
          this.puffL.add(c);
          p.items.push(this.item(c, 'puff', rnd() * 6.283));
        }
      }
    }

    // 4) Rakip kulesi mührü (yalnız parça 7)
    if (i === TOWER_PATCH) {
      const seal = this.makeSeal();
      seal.setPosition(p.cx, p.cy - 20);
      this.sealL.add(seal);
      p.items.push(this.item(seal, 'seal'));
    }
    return p;
  }

  /** Altın-bronz kule mührü: çift halka + mazgallı kule silüeti, bulutların üstünde yarı saydam. */
  makeSeal() {
    const g = this.scene.add.graphics();
    const gold = 0xd9a84e;
    const dark = 0x5a3c12;
    g.fillStyle(0xfff3d0, 0.35).fillCircle(0, 0, 58);
    g.lineStyle(5, dark, 0.55).strokeCircle(0, 2, 60);
    g.lineStyle(4, gold, 1).strokeCircle(0, 0, 60);
    g.lineStyle(2, gold, 0.9).strokeCircle(0, 0, 50);
    // kule: gövde + 3 mazgal + kapı + bayrak
    g.fillStyle(gold, 1);
    g.fillRect(-16, -14, 32, 38);
    for (const mx of [-16, -5, 6]) g.fillRect(mx, -24, 10, 10);
    g.fillRect(-1, -46, 3, 22);
    g.fillTriangle(2, -46, 20, -40, 2, -34);
    g.fillStyle(dark, 0.85);
    g.fillRoundedRect(-6, 8, 12, 16, { tl: 6, tr: 6, bl: 0, br: 0 });
    g.setAlpha(0.32);
    return g;
  }

  /** Her kapalı parçanın örtüsünü komşularına göre boyutlandırır (bkz. buildPatch 2. adım). */
  layoutVeils(animate) {
    const OVER = 70; // kapalı komşuya taşma: yumuşak kenar (dokunun %8'i ≈ 65 px) tamamen bindirmede kalır
    const IN = 55; // açık komşu tarafında içe çekilme
    const side = (has, isOpen) => (!has ? 0 : isOpen ? IN : -OVER);
    for (const p of this.patches) {
      if (p.gone) continue;
      const edge = p.r.v1 === RIVER_V;
      const L = side(p.col > 0, this.open.has(p.i - 1));
      const R = side(p.col < 2, this.open.has(p.i + 1));
      const T = side(p.row > 0, this.open.has(p.i - 3));
      const B = edge ? 50 : side(true, this.open.has(p.i + 3));
      const x0 = p.x0 + L;
      const x1 = p.x1 - R;
      const y0 = p.y0 + T;
      const y1 = p.y1 - B;
      const it = p.veil;
      it.bx = (x0 + x1) / 2;
      it.by = (y0 + y1) / 2;
      it.sx = (x1 - x0) / it.o.width;
      it.sy = (y1 - y0) / it.o.height;
      this.scene.tweens.killTweensOf(it.o);
      if (animate) {
        this.scene.tweens.add({ targets: it.o, x: it.bx, y: it.by, scaleX: it.sx, scaleY: it.sy, duration: 650, ease: 'Sine.easeInOut' });
      } else {
        it.o.setPosition(it.bx, it.by).setScale(it.sx, it.sy);
      }
    }
  }

  item(o, kind, ph = 0) {
    return { o, kind, bx: o.x, by: o.y, sx: o.scaleX, sy: o.scaleY, a: o.alpha, ph };
  }

  /** Bulut katmanının konumu: üs/bölünmüş ekranda rakip dünyası, savaşta arenanın üst yarısı. */
  place(off) {
    if (this.root.x !== off.x || this.root.y !== off.y) this.root.setPosition(off.x, off.y);
  }

  /** İzci sınırda gözetleme yaparken hedef parçanın yakın yastıklarını canlı aralar */
  setScoutPeek(id, patchIdx, prog, worldX, worldY) {
    if (patchIdx < 0 || prog <= 0) {
      this.peeks.delete(id);
      return;
    }
    this.peeks.set(id, { patch: patchIdx, prog, lx: worldX - this.root.x, ly: worldY - this.root.y });
  }

  /** Sunucunun açık parça listesiyle eşitle; yeni açılan parçaların listesini döndürür. */
  sync(list) {
    const want = new Set(list || []);
    // yeni maç: sunucu sıfırladı → hepsini geri ört
    if ([...this.open].some((i) => !want.has(i))) {
      this.open.clear();
      this.peeks.clear();
      for (const p of this.patches) this.cover(p, false);
      this.layoutVeils(false);
      for (const p of this.patches) p.veil.o.setVisible(false);
      if (this.shown) this.rollIn();
    }
    const fresh = [];
    for (const i of want) {
      if (this.open.has(i)) continue;
      this.open.add(i);
      fresh.push(i);
      this.reveal(this.patches[i], this.known && this.shown);
    }
    if (fresh.length) this.layoutVeils(this.known && this.shown);
    this.known = true;
    return fresh;
  }

  cover(p, visible = true) {
    p.gone = false;
    for (const it of p.items) {
      this.scene.tweens.killTweensOf(it.o);
      it.o.setVisible(visible).setAlpha(it.a).setScale(it.sx, it.sy).setPosition(it.bx, it.by);
    }
  }

  /**
   * Parçayı aç (0.85 sn): yastıklar rüzgârla iki yana perde gibi aralanır, hafifçe yassılaşıp erir;
   * örtü çözülür, gölge çekilir, kule mührü büyüyüp silinir. Zemindeki altın halka scene.js'ten.
   */
  reveal(p, animate) {
    p.gone = true;
    const T = this.scene.tweens;
    for (const it of p.items) {
      T.killTweensOf(it.o);
      const done = () => it.o.setVisible(false);
      if (!animate) {
        done();
        continue;
      }
      if (it.kind === 'puff') {
        const side = it.bx < p.cx ? -1 : 1;
        T.add({
          targets: it.o,
          x: it.o.x + side * (170 + Math.random() * 60),
          y: it.o.y - 18,
          scaleX: it.sx * 1.18,
          scaleY: it.sy * 0.88,
          alpha: 0,
          delay: Math.random() * 110,
          duration: 850,
          ease: 'Cubic.easeIn',
          onComplete: done,
        });
      } else if (it.kind === 'seal') {
        T.add({ targets: it.o, scaleX: 1.7, scaleY: 1.7, alpha: 0, duration: 650, ease: 'Cubic.easeOut', onComplete: done });
      } else {
        // örtü ve gölge: yastıklar aralanırken altından çözülür
        T.add({ targets: it.o, alpha: 0, delay: it.kind === 'veil' ? 160 : 0, duration: it.kind === 'veil' ? 700 : 400, onComplete: done });
      }
    }
  }

  /** Maç açılışı: kapalı parçaların bulutları nehirden yukarı doğru dalga dalga yerine oturur. */
  rollIn() {
    this.shown = true;
    this.root.setVisible(true);
    const T = this.scene.tweens;
    for (const p of this.patches) {
      if (p.gone) continue;
      for (const it of p.items) {
        T.killTweensOf(it.o);
        const v = it.by / TH2;
        const delay = Math.max(0, (RIVER_V - v) / (RIVER_V + 32)) * 1100 + Math.random() * 180;
        if (it.kind === 'puff') {
          it.o.setVisible(true).setAlpha(0).setPosition(it.bx, it.by + 70).setScale(it.sx * 0.86, it.sy * 0.86);
          T.add({ targets: it.o, alpha: it.a, y: it.by, scaleX: it.sx, scaleY: it.sy, delay, duration: 760, ease: 'Back.easeOut' });
        } else {
          it.o.setVisible(true).setAlpha(0).setPosition(it.bx, it.by);
          T.add({ targets: it.o, alpha: it.a, delay: it.kind === 'seal' ? 1500 : delay * 0.6, duration: 600 });
        }
      }
    }
  }

  /** Bulutlar sinematik bitmeden (veya yeniden bağlanınca) hemen yerinde. */
  showNow() {
    if (this.shown) return;
    this.shown = true;
    this.root.setVisible(true);
  }

  hide() {
    this.root.setVisible(false);
  }

  /** Yastıklar çok yavaş salınır, kule mührü nefes alır; izci gözetlerken önündeki yastıklar aralanır. */
  update(time) {
    if (!this.root.visible) return;
    const t = time * 0.00022;
    for (const p of this.patches) {
      if (p.gone) continue;
      let activePeek = null;
      for (const pk of this.peeks.values()) if (pk.patch === p.i) activePeek = pk;

      for (const it of p.items) {
        if (this.scene.tweens.isTweening(it.o)) continue;
        if (it.kind === 'seal') {
          const b = Math.sin(time * 0.0021);
          it.o.setScale(1 + b * 0.04).setAlpha(0.32 + b * 0.05);
          continue;
        }
        if (it.kind !== 'puff') continue;
        let ox = Math.sin(t + it.ph) * 8;
        let oy = Math.cos(t * 0.7 + it.ph) * 3;
        let alphaMul = 1;
        if (activePeek) {
          const dx = it.bx - activePeek.lx;
          const dy = it.by - activePeek.ly;
          const dist = Math.hypot(dx, dy) || 1;
          const reach = 360;
          if (dist < reach) {
            const influence = (1 - dist / reach) * activePeek.prog;
            ox += (dx / dist) * influence * 52;
            oy += (dy / dist) * influence * 34;
            alphaMul = 1 - influence * 0.45;
          }
        }
        it.o.x = it.bx + ox;
        it.o.y = it.by + oy;
        it.o.alpha = it.a * alphaMul;
      }
    }
  }
}

function mulberry(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
