// Yapıların çevresi (cevre.js'in seçtiği toprak, patika, eşya): kuşbakışı çizimi. BlitzScene'in parçası: buradaki "this" sahnedir.
import { store } from '../store.js';
import { iso, TW2, TH2 } from '../iso.js';
import { serp, susler, yerlesim } from '../cevre.js';
import { level } from '../fp/gore_level.js';
import { FX_PLAIN, FX_YER, FX_ZEMIN, WORLD_SCALE, ckey } from './base.js';

export const YER_DERIN = 8;            // zemin resminin (2) üstünde, sınır çizgilerinin (10, 14) altında
const YAKIN = 0.13;                    // bu yakınlığın altında çizilmez; o basamağa gelmeden gölgelendirici söndürür (base.js uYer)
const KANAT = 9;                       // değirmen: saniyede kare (12 kare = çeyrek dönüş)
const BEKLE = 260;                     // ms: arka arkaya kurulan surlar için liste her seferinde yeniden çıkarılmaz

export default {
  /** Yapılar değişti: listeyi az sonra yenile */
  _cevreIste() { this._cevreAn = performance.now() + (this._cevre?.size ? BEKLE : 0); },

  /** Her karede: bekleyen yenileme ve yakınlığa göre görünürlük */
  _cevreAdim() {
    this._kaleSaydam(performance.now());
    const C = this._cevre || (this._cevre = new Map()), F = store.manifest?.cevre?.f;
    if (!F || !this.hasTeamShader || !this.textures.exists('cevre')) return;
    if (this._cevreAn && performance.now() >= this._cevreAn) { this._cevreAn = 0; this._cevreKur(C, F); }
    if (this._degirmen?.length) {
      const n = this.power?.tier === 'eco' || this.power?.tier === 'min' ? 0 : Math.floor(performance.now() * 0.001 * KANAT) % 12;
      if (n !== this._kanat) { this._kanat = n; for (const o of this._degirmen) if (o.visible) o.setFrame(`degirmen_${n}`, false, false); }
    }
    const cam = this.cameras.main, v = cam.worldView, ac = cam.zoom >= YAKIN, g = this._cevreGor || (this._cevreGor = { ac: false, x0: 0, x1: 0, y0: 0, y1: 0 });
    if (ac === g.ac && (!ac || (v.x >= g.x0 && v.right <= g.x1 && v.y >= g.y0 && v.bottom <= g.y1 && g.x1 - g.x0 < v.width * 1.5 + 480)) && !g.yeni) return;
    const px = 160 + v.width * 0.08, py = 160 + v.height * 0.08;
    g.ac = ac; g.yeni = false; g.x0 = v.x - px; g.x1 = v.right + px; g.y0 = v.y - py; g.y1 = v.bottom + py;
    for (const o of C.values()) {
      if (o._sus) { const s = !ac || (o.x >= g.x0 - 260 && o.x <= g.x1 + 260 && o.y >= g.y0 - 260 && o.y <= g.y1 + 260); if (o.visible !== s) o.setVisible(s); continue; }      // bölge süsü uzaktan da görünür
      const gor = ac && o.x >= g.x0 && o.x <= g.x1 && o.y >= g.y0 && o.y <= g.y1; if (o.visible !== gor) o.setVisible(gor);
    }
  },

  /** Kalenin arkasında birim varsa gövde yarı saydam olur: asker kulelerin ardında kaybolmaz (saniyede üç kez bakılır) */
  _kaleSaydam(an) {
    if (an < (this._saydamAn || 0)) return;
    this._saydamAn = an + 330;
    const v = this.cameras.main.worldView, yakin = this.cameras.main.zoom > 0.22;
    for (const st of store.structures || []) {
      if (st.code !== 99) continue;
      const img = this._cellObjs.get(ckey(st.gx, st.gy))?.objs?.[0];
      if (!img?.active || img._cokuyor) continue;
      let ort = false;
      if (yakin && img.visible && img.x > v.x - 200 && img.x < v.right + 200 && img.y > v.y - 100 && img.y < v.bottom + 520) {
        const tepe = this._yapiOlcu(99, st.level).tepe * 0.92;
        for (const u of this.unitSprites.values()) {
          const dy = img.y - u.curY;
          if (dy > 74 && dy < tepe && Math.abs(u.curX - img.x) < 92) { ort = true; break; }
        }
      }
      if (ort === !!img._saydam) continue;
      img._saydam = ort;
      this.tweens.add({ targets: img, alpha: ort ? 0.58 : 1, duration: 260 });
    }
  },

  _cevreKur(C, F) {
    const engel = (gx, gy) => { const p = iso(gx, gy); return this._isTerrainBlocked(p.x, p.y); };
    const kal = new Set(), ilk = C.size === 0;
    const hucre = (lx, ly) => { const u = lx * WORLD_SCALE / TW2, v = ly * WORLD_SCALE / TH2; return [(u + v) / 2, (v - u) / 2]; };
    const inler = (store.wolfDens || []).map((d) => { const [gx, gy] = hucre(d.wx, d.wy); return { id: d.z, gx, gy }; });
    const sus = store.manifest?.sus && this.textures.exists('sus') ? susler(store.continent?.zones, (z) => hucre(z.cx, z.cy)).concat(level() ? store.bitki?.olu || [] : []) : [];          // kan ayarı kapalıyken ölü ve asılı adam yok
    // İnin üstüne kurulan yapı (karakol): structures.js harabeyi kaldırır
    this._inUstu = new Set(inler.filter((n) => (store.structures || []).some((s) => Math.hypot(s.gx - n.gx, s.gy - n.gy) < 2.6)).map((n) => n.id));
    const bolge = (gx, gy) => { const p = iso(gx, gy); return this.hitTestZone(p.x, p.y); };
    for (const e of yerlesim(store.structures || [], engel, inler, bolge, sus, store.bitki)) {
      if (e.sus) { this._susKoy(e, C, kal, ilk); continue; }
      const key = `${e.ad}:${e.gx.toFixed(2)},${e.gy.toFixed(2)}`;
      if (kal.has(key) || !F[e.ad]) continue;
      kal.add(key);
      if (C.has(key)) continue;
      const p = iso(e.gx, e.gy), yer = e.ad[0] === 'y', o = this._cevreResim(e.ad, p.x, p.y, yer ? YER_DERIN : 1000 + (e.gx + e.gy) * 10 + 1.5, e.f).setVisible(false);
      this._applyFx(o, yer ? null : e.ownerId, yer ? FX_ZEMIN : FX_YER);
      C.set(key, o);
      if (!ilk && !this._fpAsleep) { o.setAlpha(0); this.tweens.add({ targets: o, alpha: 1, duration: 500 }); }
    }
    for (const [key, o] of C) {
      if (kal.has(key)) continue;
      C.delete(key);
      if (!o.visible || this._fpAsleep) { this.tweens.killTweensOf(o); o.destroy(); continue; }
      this.tweens.killTweensOf(o);
      this.tweens.add({ targets: o, alpha: 0, duration: 500, onComplete: () => o.destroy() });
    }
    if (this._cevreGor) this._cevreGor.yeni = true;
    this._degirmen = [...C.values()].filter((o) => o._sus === 'degirmen'); this._kanat = -1;
    this._susTorch = [...C.values()].filter((o) => o._tg).map((o) => o._tg);
    this.torchGlows = this.torchGlows.filter((t) => !t.sus).concat(this._susTorch);
  },

  /** Bölge süsü: ayrı duran her parçası (taş, çadır, direk) kendi derinliğinde ayrı resim; asker aralarından doğru görünür */
  _susKoy(e, C, kal, ilk) {
    const F = store.manifest.sus.f, tex = this.textures.get('sus');
    if (!this._susParca) { this._susParca = new Map(); for (const k of Object.keys(F)) { const a = k.startsWith('degirmen') ? 'degirmen_0' : k.slice(0, k.lastIndexOf('_')), L = this._susParca.get(a); if (L) L.push(k); else this._susParca.set(a, [k]); if (!tex.has(k)) tex.add(k, 0, ...F[k].slice(0, 4)); } }
    const p = iso(e.gx, e.gy), deg = e.ad === 'degirmen_0';
    for (const k of deg ? ['degirmen_0'] : this._susParca.get(e.ad) || []) {
      const key = `${k}:${e.gx.toFixed(2)},${e.gy.toFixed(2)}`, f = F[k], yer = f[6] === null;
      kal.add(key);
      if (C.has(key)) continue;
      const o = this.add.image(p.x, p.y, 'sus', k).setOrigin(f[4] / f[2], f[5] / f[3]).setScale(1 / f[7]).setDepth(yer ? YER_DERIN + 0.6 : 1000 + (e.gx + e.gy + f[6]) * 10 + 1.5).setVisible(false);
      this._applyFx(o, null, yer ? FX_ZEMIN : FX_PLAIN + 0.25);
      o._sus = deg ? 'degirmen' : 'sus';
      C.set(key, o);
      if (!ilk && !this._fpAsleep) { o.setAlpha(0); this.tweens.add({ targets: o, alpha: 1, duration: 500 }); }
    }
    const ocak = e.ad.startsWith('goblin');
    if ((!ocak && !e.ad.startsWith('rune')) || !this.textures.exists('dn_torch') || !this.textures.exists('torch_glow')) return;
    // Çapulcu ocağının canlı ateşi, dikilitaşların mavi parıltısı: yapıların ateşiyle aynı liste titretir; ocak geceleri aynı ışık havuzunu açar
    const kh = `hale:${e.gx.toFixed(2)},${e.gy.toFixed(2)}`, ka = `alev:${kh}`, d = 1000 + (e.gx + e.gy) * 10, boy = ocak ? 0.95 : 2.1;
    kal.add(kh); if (ocak) kal.add(ka);
    if (C.has(kh)) return;
    const hale = this.add.image(p.x, p.y - (ocak ? 28 : 34), 'torch_glow').setBlendMode(Phaser.BlendModes.ADD).setScale(boy).setAlpha(0.3).setDepth(d + (ocak ? 2.3 : 40)).setVisible(false);
    const alev = ocak ? this.add.image(p.x, p.y - 4, 'dn_torch', 'alev_0').setOrigin(0.5, 0.98).setScale(1.35).setDepth(d + 2.2).setVisible(false) : null;
    if (!ocak) hale.setTint(0x3f8cff);
    hale._sus = 'ates';
    hale._tg = { spr: hale, torch: alev, baseScale: boy, phase: serp(Math.round(e.gx), Math.round(e.gy)) * 10, small: true, frame0: 0, pool: ocak ? { x: p.x, y: p.y + 6, r: 640 } : { x: p.x, y: p.y, r: 430, soguk: true }, top: null, sus: true };
    C.set(kh, hale);
    if (alev) { alev._sus = 'ates'; C.set(ka, alev); }
  },

  /** Çevre atlasından tek parça; dayandığı nokta (x, y) */
  _cevreResim(ad, x, y, depth, flip = false) {
    const C = store.manifest.cevre, f = C.f[ad], tex = this.textures.get('cevre');
    if (!tex.has(ad)) tex.add(ad, 0, f[0], f[1], f[2], f[3]);
    return this.add.image(x, y, 'cevre', ad).setOrigin((flip ? f[2] - f[4] : f[4]) / f[2], f[5] / f[3]).setScale(1 / C.k).setFlipX(flip).setDepth(depth);
  },

  _cevreTemizle() {
    for (const o of this._cevre?.values() || []) { this.tweens.killTweensOf(o); o.destroy(); }
    this._cevre?.clear();
    this._degirmen = this._susTorch = null;
    this._cevreIste();          // bölge süsleri lobide de durur
  },
};
