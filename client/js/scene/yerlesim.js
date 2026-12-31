// Yapıların çevresi (cevre.js'in seçtiği toprak, patika, eşya): kuşbakışı çizimi. BlitzScene'in parçası: buradaki "this" sahnedir.
import { store } from '../store.js';
import { iso, TW2, TH2 } from '../iso.js';
import { parcaAdi, serp, susler, yerlesimAdim } from '../cevre.js';
import { level } from '../fp/gore_level.js';
import { yerAgi } from './gpu.js';
import { FX_PLAIN, FX_YER, FX_ZEMIN, WORLD_SCALE, ckey } from './base.js';

export const YER_DERIN = 8;            // zemin resminin (2) üstünde, sınır çizgilerinin (10, 14) altında
const YAKIN = 0.13;                    // bu yakınlığın altında çizilmez; o basamağa gelmeden gölgelendirici söndürür (base.js uYer)
const KANAT = 9;                       // değirmen: saniyede kare (12 kare = çeyrek dönüş)
const BEKLE = 60, EN_GEC = 120;        // ms: arka arkaya kurulan surlar için liste her seferinde yeniden çıkarılmaz; ardı kesilmese de en geç bu kadar beklenir
const DILIM = 1;                       // ms: liste bir karede en çok bu kadar sürer, kalanı sonraki kareye kalır (300 yapıda 2-3 kare)
const PISIR = 700;                     // ms: yeni yol belirdikten sonra tek parça ağa geçer; bu aralıktan sık kurulmaz
const BELIR = 340;                     // ms: yeni eşya belirir, kalkan söner

const NO = new Map();                  // görsel adı → numara
/** Parçanın kimliği: adı ve santim hücreye yuvarlanmış yeri. Sayıdır: karede binlerce yazı üretilmez (haritanın yarısı < 1310 hücre) */
function kimlik(ad, gx, gy) {
  let n = NO.get(ad); if (n === undefined) NO.set(ad, n = NO.size);
  return (n * 262144 + Math.round(gx * 100) + 131072) * 262144 + Math.round(gy * 100) + 131072;
}

/** Görüş penceresinde mi; bölge süsü uzaktan da görünür. Gelişen bölgenin ek bitkisi zayıf kademede (g.sade) çizilmez */
const gorunur = (o, g) => (o._pisik || (o._ek && g.sade) ? false : o._sus ? !g.ac || (o.x >= g.x0 - 260 && o.x <= g.x1 + 260 && o.y >= g.y0 - 260 && o.y <= g.y1 + 260) : g.ac && o.x >= g.x0 && o.x <= g.x1 && o.y >= g.y0 && o.y <= g.y1);

export default {
  /** Yapılar değişti: listeyi az sonra yenile. Süren iş varsa önce o biter: ardı kesilmeyen değişiklik listeyi yarım bırakmaz */
  _cevreIste() {
    const an = performance.now();
    if (!this._cevreAn) this._cevreIlk = an;
    this._cevreAn = this._cevre?.size ? Math.min(an + BEKLE, this._cevreIlk + EN_GEC) : an;
  },

  /** Her karede: bekleyen yenileme ve yakınlığa göre görünürlük */
  _cevreAdim() {
    this._kaleSaydam(performance.now());
    const C = this._cevre || (this._cevre = new Map()), F = store.manifest?.cevre?.f;
    if (!F || !this.hasTeamShader || !this.textures.exists('cevre')) return;
    if (!this._cevreIsi && this._cevreAn && performance.now() >= this._cevreAn) { this._cevreAn = 0; this._cevreIsi = this._cevreKur(C, F, C.size === 0); this._cevreHemen = C.size === 0; }
    if (this._cevreIsi) {          // harita yeni açıldıysa tek seferde, maç sürerken dilim dilim
      const son = performance.now() + DILIM;
      do if (this._cevreIsi.next().done) { this._cevreIsi = null; break; } while (this._cevreHemen || performance.now() < son);
    }
    const sade = this.power?.tier === 'eco' || this.power?.tier === 'min';
    if (this._degirmen?.length) {
      const n = sade ? 0 : Math.floor(performance.now() * 0.001 * KANAT) % 12;
      if (n !== this._kanat) { this._kanat = n; for (const o of this._degirmen) if (o.visible) o.setFrame(`degirmen_${n}`, false, false); }
    }
    if (this._pisirAn && !this._cevreIsi && performance.now() >= this._pisirAn) this._yerPisir();
    const cam = this.cameras.main, v = cam.worldView, ac = cam.zoom >= YAKIN, g = this._cevreGor || (this._cevreGor = { ac: false, sade: false, x0: 0, x1: 0, y0: 0, y1: 0 });
    if (sade !== g.sade) { g.sade = sade; g.yeni = true; this._pisirAn = 1; }
    if (this._yerAg && this._yerAg.visible !== ac) this._yerAg.setVisible(ac);
    if (ac === g.ac && (!ac || (v.x >= g.x0 && v.right <= g.x1 && v.y >= g.y0 && v.bottom <= g.y1 && g.x1 - g.x0 < v.width * 1.5 + 480)) && !g.yeni) return;
    const px = 160 + v.width * 0.08, py = 160 + v.height * 0.08;
    g.ac = ac; g.yeni = false; g.x0 = v.x - px; g.x1 = v.right + px; g.y0 = v.y - py; g.y1 = v.bottom + py;
    for (const o of C.values()) {
      const gor = gorunur(o, g); if (o.visible !== gor) o.setVisible(gor);
    }
  },

  /** Belirmesi biten yol ve toprak parçaları tek ağda toplanır (gpu.js yerAgi); hâlâ beliren varsa az sonra yeniden bakılır */
  _yerPisir() {
    this._pisirAn = 0;
    if (!this._yerAg?.scene) this._yerAg = yerAgi(this.add.graphics().setDepth(YER_DERIN));
    if (!this._yerAg) return;
    const L = [], sade = !!this._cevreGor?.sade;
    let kalan = false;
    for (const o of this._cevre.values()) {
      if (!o._yer) continue;
      if (o._alpha < 1) { kalan = true; continue; }
      o._pisik = true;
      if (o.visible) o.setVisible(false);
      if (!(o._ek && sade)) L.push(o);
    }
    this._yerAg.yaz(L);
    if (kalan) this._pisirAn = performance.now() + PISIR;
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

  /** Haritaya bağlı, maç boyu değişmeyenler: süslerin yeri, in çevresinin engel ve bölge cevapları. Harita, bitki ya da kan ayarı değişince yenilenir */
  _cevreSabit(hucre) {
    const B = this._cevreB, kan = !!level(), sus = !!store.manifest?.sus && this.textures.exists('sus');
    if (B && B.kita === store.continent && B.izgara === store.terrainGrid && B.bitki === store.bitki && B.kan === kan && B.susVar === sus) return B;
    return this._cevreB = { kita: store.continent, izgara: store.terrainGrid, bitki: store.bitki, kan, susVar: sus, bellek: new Map(),
      sus: sus ? susler(store.continent?.zones, (z) => hucre(z.cx, z.cy)).concat(kan ? store.bitki?.olu || [] : []) : [] };          // kan ayarı kapalıyken ölü ve asılı adam yok
  },

  /**
   * Listeyi çıkarır, haritadakiyle farkını uygular. Adım adım yürür (_cevreAdim): her "yield"de kare bırakılabilir.
   * Yalnız yapının canı değiştiyse çevre aynıdır: hiç başlamadan biter. Seviye değişince yolun ve bitkinin kademesi değişir.
   */
  *_cevreKur(C, F, ilk) {
    const engel = (gx, gy) => { const p = iso(gx, gy); return this._isTerrainBlocked(p.x, p.y); };
    const bolge = (gx, gy) => { const p = iso(gx, gy); return this.hitTestZone(p.x, p.y); };
    const hucre = (lx, ly) => { const u = lx * WORLD_SCALE / TW2, v = ly * WORLD_SCALE / TH2; return [(u + v) / 2, (v - u) / 2]; };
    const inler = (store.wolfDens || []).map((d) => { const [gx, gy] = hucre(d.wx, d.wy); return { id: d.z, gx, gy }; });
    const S = store.structures || [], B = this._cevreSabit(hucre), E = this._cevreSon;
    if (!ilk && E && E.B === B && E.S.length === S.length && E.inler.length === inler.length
      && E.inler.every((n, i) => n.id === inler[i].id && n.gx === inler[i].gx && n.gy === inler[i].gy)
      && E.S.every((e, i) => e.id === S[i].id && e.level === S[i].level && e.zoneId === S[i].zoneId && e.code === S[i].code && e.gx === S[i].gx && e.gy === S[i].gy && e.ownerId === S[i].ownerId)) return;
    const Y = S.map((s) => ({ id: s.id, code: s.code, level: s.level, zoneId: s.zoneId, gx: s.gx, gy: s.gy, ownerId: s.ownerId }));          // iş kareler sürer, store.structures yerinde değişir
    this._cevreSon = null;
    // İnin üstüne kurulan yapı (karakol): structures.js harabeyi kaldırır
    this._inUstu = new Set(inler.filter((n) => Y.some((s) => Math.hypot(s.gx - n.gx, s.gy - n.gy) < 2.6)).map((n) => n.id));
    const L = yield* yerlesimAdim(Y, engel, inler, bolge, B.sus, B.bitki, B.bellek), tur = this._cevreTur = (this._cevreTur || 0) + 1;          // tur: bu listede olan parçalar damgalanır, damgasızlar kalkar
    for (let i = 0; i < L.length; i++) {
      if (!(i & 31)) yield;
      const e = L[i];
      if (e.sus) { this._susKoy(e, C, tur, ilk); yield; continue; }
      const ad = parcaAdi(e, F), key = kimlik(ad, e.gx, e.gy), var_ = C.get(key);
      if (var_ ? var_._tur === tur : !F[ad]) continue;
      const yer = ad[0] === 'y', sahip = yer ? null : e.ownerId;
      if (var_) { var_._tur = tur; if (var_._sahip !== sahip) this._applyFx(var_, var_._sahip = sahip, FX_YER); continue; }          // bölge el değiştirdi: eşya yeni sahibinin renginde
      const p = iso(e.gx, e.gy), o = this._cevreResim(ad, p.x, p.y, yer ? YER_DERIN : 1000 + (e.gx + e.gy) * 10 + 1.5, e.f);
      this._applyFx(o, o._sahip = sahip, yer ? FX_ZEMIN : FX_YER);
      o._tur = tur; o._yer = yer; if (yer) this._pisirAn ||= performance.now() + PISIR;
      o._ek = e.k > 1 && (!yer || ad.startsWith('y_ot'));
      this._cevreGoster(o, ilk);
      C.set(key, o);
      yield;
    }
    yield;
    const git = [], gitSus = [], degirmen = [], ates = [];
    for (const [key, o] of C) if (o._tur !== tur) (o._sus ? gitSus : git).push(key); else if (o._sus === 'degirmen') degirmen.push(o); else if (o._tg) ates.push(o._tg);
    yield;
    // Kalkacak yol ağdan çıkar, kendi resmi olarak söner
    let coz = false;
    for (const key of git) { const o = C.get(key); if (o._pisik) { coz = true; o._yer = o._pisik = false; o.setVisible(!!this._cevreGor && gorunur(o, this._cevreGor)); } }
    if (coz) this._yerPisir();
    for (let i = 0; i < git.length; i++) { this._cevreKaldir(C, git[i]); if ((i & 7) === 7) yield; }          // oyuncu elenince yüzlercesi birden kalkar
    // Buradan sonrası tek adımdır: kalkan ateş, titreşim listesinden aynı karede çıkar
    for (const key of gitSus) this._cevreKaldir(C, key);
    if (this._cevreGor) this._cevreGor.yeni = true;
    this._degirmen = degirmen; this._kanat = -1;
    this._susTorch = ates;
    this.torchGlows = this.torchGlows.filter((t) => !t.sus).concat(ates);
    this._cevreSon = { B, S: Y, inler };
  },

  _cevreKaldir(C, key) {
    const o = C.get(key);
    C.delete(key);
    this.tweens.killTweensOf(o);
    if (!o.visible || this._fpAsleep) { o.destroy(); return; }
    this.tweens.add({ targets: o, alpha: 0, delay: this._acilisPay(o), duration: BELIR, onComplete: () => o.destroy() });
  },

  /** Yeni konan parça: görüş içindeyse hemen, yumuşakça belirir (iş bitmeden de) */
  _cevreGoster(o, ilk) {
    const g = this._cevreGor;
    o.setVisible(!ilk && !!g && gorunur(o, g));
    if (!ilk && !this._fpAsleep) { o.setAlpha(0); this.tweens.add({ targets: o, alpha: 1, delay: this._acilisPay(o), duration: BELIR }); }
  },

  /** Bölge süsü: ayrı duran her parçası (taş, çadır, direk) kendi derinliğinde ayrı resim; asker aralarından doğru görünür */
  _susKoy(e, C, tur, ilk) {
    const F = store.manifest.sus.f, tex = this.textures.get('sus');
    if (!this._susParca) { this._susParca = new Map(); for (const k of Object.keys(F)) { const a = k.startsWith('degirmen') ? 'degirmen_0' : k.slice(0, k.lastIndexOf('_')), L = this._susParca.get(a); if (L) L.push(k); else this._susParca.set(a, [k]); if (!tex.has(k)) tex.add(k, 0, ...F[k].slice(0, 4)); } }
    const p = iso(e.gx, e.gy), deg = e.ad === 'degirmen_0';
    for (const k of deg ? ['degirmen_0'] : this._susParca.get(e.ad) || []) {
      const key = kimlik(k, e.gx, e.gy), f = F[k], yer = f[6] === null, eski = C.get(key);
      if (eski) { eski._tur = tur; continue; }
      const o = this.add.image(p.x, p.y, 'sus', k).setOrigin(f[4] / f[2], f[5] / f[3]).setScale(1 / f[7]).setDepth(yer ? YER_DERIN + 0.6 : 1000 + (e.gx + e.gy + f[6]) * 10 + 1.5);
      this._applyFx(o, null, yer ? FX_ZEMIN : FX_PLAIN + 0.25);
      o._sus = deg ? 'degirmen' : 'sus'; o._tur = tur;
      this._cevreGoster(o, ilk);
      C.set(key, o);
    }
    const ocak = e.ad.startsWith('goblin');
    if ((!ocak && !e.ad.startsWith('rune')) || !this.textures.exists('dn_torch') || !this.textures.exists('torch_glow')) return;
    // Çapulcu ocağının canlı ateşi, dikilitaşların mavi parıltısı: yapıların ateşiyle aynı liste titretir; ocak geceleri aynı ışık havuzunu açar
    const kh = kimlik('hale', e.gx, e.gy), ka = kimlik('alev', e.gx, e.gy), d = 1000 + (e.gx + e.gy) * 10, boy = ocak ? 0.95 : 2.1;
    if (C.has(kh)) { C.get(kh)._tur = tur; if (ocak) C.get(ka)._tur = tur; return; }
    const hale = this.add.image(p.x, p.y - (ocak ? 28 : 34), 'torch_glow').setBlendMode(Phaser.BlendModes.ADD).setScale(boy).setAlpha(0.3).setDepth(d + (ocak ? 2.3 : 40)).setVisible(false);
    const alev = ocak ? this.add.image(p.x, p.y - 4, 'dn_torch', 'alev_0').setOrigin(0.5, 0.98).setScale(1.35).setDepth(d + 2.2).setVisible(false) : null;
    if (!ocak) hale.setTint(0x3f8cff);
    hale._sus = 'ates'; hale._tur = tur;
    hale._tg = { spr: hale, torch: alev, baseScale: boy, phase: serp(Math.round(e.gx), Math.round(e.gy)) * 10, small: true, frame0: 0, pool: ocak ? { x: p.x, y: p.y + 6, r: 640 } : { x: p.x, y: p.y, r: 430, soguk: true }, top: null, sus: true };
    C.set(kh, hale);
    if (alev) { alev._sus = 'ates'; alev._tur = tur; C.set(ka, alev); }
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
    this._yerAg?.yaz([]);
    this._degirmen = this._susTorch = this._cevreIsi = this._cevreSon = null;
    this._cevreAn = 0;
    this._cevreIste();          // bölge süsleri lobide de durur
  },
};
