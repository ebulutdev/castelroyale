// Kuşbakışında emir ve hamle gösterimi: ordunun nereye, kime, hangi yoldan, hangi düzende gideceği; toplanma sancakları, seçim halkaları, ordu rozetleri.
// combat.js → kit kurar; sil() kare başında, ciz(dt) kare sonunda (birimlerin yeni yeri belli olduktan sonra) çağrılır. Karede bellek ayırmaz.
// Parçalar Blender'da pişti (art/fx/kab_emir.py), ışığı ve gölgeyi oyunda alır (kabartma.js). İki katman: yer askerin altında, hava askerin üstünde.
//   yuru()   yürüyüş emri: sancak saplanır, mevziler damgalanır, yol akar. Emir kayıtta kalır; ordusu seçildikçe yeniden görünür, varan askerin damgası söner.
//   saldir() saldırı emri: hedefin altında kızgın halka, tepesinde ucu onu gösteren kılıçlı mühür; hedef düşünce dağılır.
//            İmleç düşmanın üstündeyken aynı mühür soğuk durur: emir verilince o mühür kızışıp yere vurur (hedef başına hep tek mühür).
//   Yakında asker başına damga, uzakta (UZAK) sınıf başına bir iri damga: damgalar birbirine kaynayarak geçer.
//   Girdi: S.formAim (select.js: basılı tutup çevirme), S.selBox, S._rozet (units.js), store.rallyPlacementMode
import { store, IS_MOBILE } from '../store.js';
import { sfx } from '../sfx.js';
import { computeTacticalSlots, computeMarchSlots } from '../tactics.js';
import { SlotPool } from '../worldfx.js';
import { WORLD_SCALE, FORM_ISO_Y, HERO_KINDS, isCamp } from './base.js';
import { LX, LY } from '../fp/coords.js';
import { KAB, KabGfx, kabSayfa, kabIsik, MX, MY, GOLGE_X, GOLGE_Y } from './kabartma.js';
import { Rota, YOL_NOKTA } from './rota.js';

const AZ = 160, EMIR = 6, ROZET = 96, SANCAK = 9, HALKA = IS_MOBILE ? 16 : 32, KESEK = IS_MOBILE ? 24 : 60;
const AZALT = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const KUMAS = 8, BOYALI = 9, KIZGIN = 10;           // kendi gölgelendirici dallarımız: dalgalanan kumaş · tek renge boyanmış maden (hazine halkası) · soğuktan kora ısınan demir (p: ısı, q: ak kor)
const UZAK = 0.33, UZAK_GERI = 0.36;                // bu yakınlığın altında düzen sınıf damgalarıyla anlatılır; geri dönüş eşiği ayrıdır (eşikte titremesin)
const DUSUS = 0.115, YUK = 2.7;                     // sancağın düşüş süresi (sn) ve yüksekliği (m)
const KALK = 34;                                    // saldırı mührü kalabalıkta en çok bu kadar yükselir (ekran pikseli)
const SOKUS = 0.17, RET = 0.62;                     // toplanma sancağı: elden bırakılınca havalanıp saplanması · dikilemeyecek yere basınca reddin süresi (sn)
const SIM = ['sim_kilic', 'sim_kalkan', 'sim_yay', 'sim_at', 'sim_tac'], DAMGA = [0.90, 0.98, 0.90, 1.12, 1.42];
const KOD = { soldier: 0, paladin: 1, archer: 2, knight: 3 };
const kod = (k) => (HERO_KINDS.has(k) ? 4 : KOD[k] ?? 0);
const SIRA = [4, 1, 0, 2, 3];                       // önden arkaya: komutan, kalkanlı, kılıçlı, okçu; atlı kanatta
/** Tabanın boyu: halka (asker), halka_b (komutan) çarpanı */
const TABAN = { soldier: 0.90, archer: 0.88, paladin: 1.0, knight: 1.34 };
const ALTIN = 0xffc873, KORLU = 0xff7a34, BEYAZ = 0xffffff, FILDISI = 0xe6d6b8;

/** Emir verilmeden inen sancağın yerden yüksekliği (m): hızla iner, dizin üstünde asılı bekler */
const asiliYk = (t, z) => 0.40 + (YUK - 0.40) * Math.exp(-t * 15) + (AZALT ? 0 : 0.05 * Math.sin(z * 4));
const kis = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const yumusak = (v, a, b) => { v = kis((v - a) / (b - a)); return v * v * (3 - 2 * v); };
/** Damga vuruşu: yukarıdan iner (1,5 → 1), çarpar, hafif sekip oturur. t: sn */
const vur = (t) => (t < 0.085 ? 1.5 - 0.5 * (t / 0.085) ** 2 : 1 - 0.10 * Math.exp((0.085 - t) * 17) * Math.cos((t - 0.085) * 40));
/** İki dörtgenin örtüştüğü alan */
const ortu = (ax, ay, bx, by, cx, cy, dx, dy) => Math.max(0, Math.min(bx, dx) - Math.max(ax, cx)) * Math.max(0, Math.min(by, dy) - Math.max(ay, cy));
const parcaYon = (P, j) => Math.atan2((P[j * 2 + 1] - P[j * 2 - 1]) / MY, (P[j * 2] - P[j * 2 - 2]) / MX);
const yaklas = (v, hedef, dt, hiz) => hedef + (v - hedef) * Math.exp(-dt * hiz);
const renkSayi = new Map(), renk = (c) => { let v = renkSayi.get(c); if (v === undefined) renkSayi.set(c, (v = parseInt(c.slice(1), 16) || 0xffffff)); return v; };

/** Altının üstünde kaybolduğu açık krallık rengi mi (sarı, beyaz); kumaş gölgelendiricisindeki eşikle aynı */
const acikRenk = (c) => (c >> 16 & 255) * 0.30 + (c >> 8 & 255) * 0.59 + (c & 255) * 0.11 > 184;

/** Kumaş: krallık rengini alır; kıvrımın eğimi köşelerden gelir (vEk.xy), yatık yerler gölgede kalır (vEk.z) */
const GLSL = `if (bicim < 8.5) {
    vec4 t = doku(vUv), n = nrm(vUv); vec3 r = t.rgb / max(t.a, 0.004);
    float mx = max(r.r, max(r.g, r.b)), mn = min(r.r, min(r.g, r.b));
    float m = smoothstep(0.10, 0.26, (mx - mn) / max(mx, 0.02)), acik = smoothstep(0.66, 0.78, dot(vRenk.rgb, vec3(0.30, 0.59, 0.11)));      // m: altın işleme · acik: sarı, beyaz krallık (altın orada kaybolur)
    vec3 b = mix(r * vRenk.rgb * mix(0.94, 1.22, acik), mix(r, dot(r, vec3(0.40, 0.45, 0.15)) * vec3(0.40, 0.21, 0.10), acik), m);      // boyanan kumaş koyu kalır, altın işleme öne çıkar; açık renkte kumaş parlar, işleme koyu deridir
    vec3 N = normalize(vec3(n.x + (vEk.x * 2.0 - 1.0) * 1.5, n.y + (vEk.y * 2.0 - 1.0) * 1.5, n.z));
    vec3 s = isikla(b, N, 0.25) * mix(0.56, 1.06, vEk.z) + b * b * uOrtam.rgb * 0.14;
    c = vec4(min(s + b * isi, vec3(1.0)) * t.a, t.a) * a;
  } else if (bicim < 9.5) {
    vec4 t = doku(vUv), n = nrm(vUv); vec3 r = t.rgb / max(t.a, 0.004), b = vRenk.rgb * (0.10 + 1.25 * dot(r, vec3(0.40, 0.45, 0.15)));
    c = vec4(min(isikla(b, n.xyz, 0.6) + b * isi, vec3(1.0)) * t.a, t.a) * a;
  } else if (bicim < 10.5) {
    vec4 t = doku(vUv), n = nrm(vUv); vec3 r = t.rgb / max(t.a, 0.004); float al = t.a;
    float g = gurultu(vYer.xy * 0.11) * 0.65 + gurultu(vYer.xy * 0.31) * 0.35, k = smoothstep(0.05, 0.6, n.w - 1.0), h = smoothstep(g * 0.7, g * 0.7 + 0.3, vAyar.z);
    r = mix(r, vec3(0.105, 0.088, 0.078), k * (1.0 - h));                          // soğukken kor yerleri kara demir oluktur
    vec3 kz = mix(vec3(0.80, 0.13, 0.025), vec3(1.0, 0.47, 0.10), clamp(smoothstep(0.38, 0.68, r.g) * 0.55 + isi * 0.32, 0.0, 1.0));      // koyu kızıldan turuncuya: üst üste binip beyaza yanmasın
    vec3 s = mix(isikla(r * vRenk.rgb, n.xyz, clamp(n.w, 0.0, 1.0)), kz, k * h) + vec3(1.0, 0.72, 0.36) * vAyar.w * (0.10 + 0.9 * k * h);
    if (vAyar.y > 0.002) { float e = vAyar.y * 1.2; al *= smoothstep(e - 0.2, e, g); s += vec3(1.0, 0.5, 0.15) * (1.0 - smoothstep(e, e + 0.12, g)) * 0.7; }
    c = vec4(min(s, vec3(1.0)) * al, al) * a;
  }`;

/** Uzak bakışın sınıf damgaları (en çok 6): sınıf, kanat (−1 sol, 1 sağ), sıra, asker sayısı, ortalama yer; d, l: düzendeki yeri; X, Y: ekrandaki yeri (yürünür zemine oturmuş), hx, hy: gitmek istediği; v: varan payı */
const yeniSinif = () => ({ n: 0, k: new Uint8Array(6), kanat: new Int8Array(6), sira: new Uint8Array(6), say: new Int16Array(6), lat: new Float32Array(6), dep: new Float32Array(6), d: new Float32Array(6), l: new Float32Array(6), v: new Float32Array(6), X: new Float32Array(6), Y: new Float32Array(6), hx: new Float32Array(6), hy: new Float32Array(6), arka: 0, yan: 0, bayrak: 0 });

const yeniEmir = () => ({
  canli: false, tip: 0, hizli: false, hedef: 0, x: 0, y: 0, fx: 0, fy: 1, yon: 0, r: 1, ust: 0, t: 0, once: 0, gor: 0, bit: 0, vurdu: false, sec: false, bak: 0, bos: 0,
  bas: 0, ortak: false, kalk: 0, kalkH: 0, uzer: 0, uzerH: 0,        // mühür: nasıl başladığı (0 gökten, 1 soğuk mühürden, 2 kızgın mühürden), aynı hedefte yenisi var, can çubuklarının üstüne kalkma (px), imleç üstünde
  n: 0, var: 0, id: new Int32Array(AZ), sx: new Float32Array(AZ), sy: new Float32Array(AZ), kx: new Float32Array(AZ), ky: new Float32Array(AZ), kay: 0, sk: new Uint8Array(AZ), sv: new Float32Array(AZ), sg: new Float32Array(AZ), U: yeniSinif(),
  la: new Float32Array(AZ), de: new Float32Array(AZ), cik: new Uint8Array(AZ), uye: 0, son: 1, sol: 0, sag: 0, solH: 0, sagH: 0, onH: 0, yanPay: 0, onPay: 0, cep: 0,      // düzen içindeki yer (sağa, ileri), emirden ayrılan; kalan asker sayısı ve ön cephenin onlara göre daralan sınırları
  on: 0, yari: 0, P: new Float32Array(YOL_NOKTA * 2), pn: 0, L: new Float32Array(YOL_NOKTA), boy: 0, il: 0, pay: 1, payH: 1, yolT: 0, hazir: false, bekler: false, yk: 0, dus: DUSUS, tam: false, tohum: 0, bx: 0, by: 0,
});

export class Emir {
  constructor(scene) {
    this.scene = scene;
    this.sayfa = kabSayfa(scene, 'emir');
    this.yer = new KabGfx(scene, 81.4, this.sayfa, { ad: 'Emir', glsl: GLSL });
    this.hava = new KabGfx(scene, 4891, this.sayfa, { ad: 'Emir', glsl: GLSL });
    this.uzakta = false;
    this.halkalar = new SlotPool(HALKA, () => ({ x: 0, y: 0, r: 0, col: 0, t: 0, dur: 0 }));
    this.kesekler = new SlotPool(KESEK, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, b: 0, k: 0, t: 0 }));
    this.emirler = Array.from({ length: EMIR }, yeniEmir);
    this.rota = new Rota(scene);
    this.nis = { kaynak: null, n: 0, t: 0, tb: 0, q: 0, kapan: 0, devir: false, yk: YUK, wx: 0, wy: 0, fx: 0, fy: 1, aimed: false, id: new Int32Array(AZ), sk: new Uint8Array(AZ), lat: new Float32Array(AZ), dep: new Float32Array(AZ), X: new Float32Array(AZ), Y: new Float32Array(AZ), hx: new Float32Array(AZ), hy: new Float32Array(AZ), on: 0, yari: 0, yon: 0, sx: 0, sy: 0, U: yeniSinif(), yol: yeniEmir() };
    this.dolu = new Uint8Array(AZ); this.gx = new Float32Array(AZ); this.gy = new Float32Array(AZ);      // yerleşim hesabının geçici dizileri
    this.kX = new Float32Array(6); this.kY = new Float32Array(6); this.kU = new Float32Array(6); this.kV = new Float32Array(6); this.kB = new Float32Array(5);      // _onYari ve _kalkis'in geçici dizileri
    this.bek = { q: 0, tur: 0, x: 0, y: 0, yk: YUK, t: 0, p: 0 };                                              // basılı tutma: 1 düzen, 2 kutu, 3 yapı
    this.sancak = Array.from({ length: SANCAK }, () => ({ x: NaN, y: NaN, t: 9, vurdu: true, el: false }));
    this.rz = Array.from({ length: ROZET }, () => ({ id: 0, canli: false, x: 0, y: 0, n: 0, t: 0, pop: 1, gor: 0, son: 0, col: 0, pakt: 0, kurt: false, alfa: false, sec: false, sav: false, yon: 9, yuru: 0, ox: 0, c: null }));
    this.rzTik = 0; this.geri = 0; this.imlec = [0, 1].map(() => ({ id: 0, tip: 0, q: 0, x: 0, y: 0, r: 1, ust: 0, kalk: 0, kalkH: 0 })); this.imlecBak = 0; this.uzak = 0; this.uzakta2 = false; this.ny = 0; this.nx = 0; this.aday = { id: 0, tip: 0, x: 0, y: 0, r: 0, ust: 0 }; this.hayalet = 0; this.hayR = 0; this.hayS = 0; this.hayX = 0; this.hayY = 0; this.hayKx = 0; this.hayKy = 0; this.hayV = false; this.dfx = 0; this.dfy = 1; this.yeni = { x: 0, y: 0, fx: 0, fy: 1, t: 0 }; this.giden = { x: 0, y: 0, t: 0 }; this.tohum = 1;
  }

  sil() { this.yer.clear(); this.hava.clear(); }

  temizle() {
    this.halkalar.clear(); this.kesekler.clear();
    for (const s of this.sancak) { s.x = NaN; s.t = 9; s.vurdu = true; }
    for (const r of this.rz) r.canli = false;
    const N = this.nis; N.kaynak = null; N.q = N.kapan = N.n = 0; if (this.rota.sahip === N.yol) this.rota.sahip = null; N.yol.bekler = false;
    for (const I of this.imlec) I.q = 0;
    this.bek.q = 0; this.hayalet = this.hayS = this.yeni.t = this.giden.t = 0; this.sil();      // emirler kalır: komutan gözünden dönünce ordunun nereye gittiği yine okunur
  }

  birak() { this.yer.destroy(); this.hava.destroy(); }

  // ---------------------------------------------------------------- dışarıdan çağrılanlar

  /** Olay ve seçim işareti: yerde açılıp kapanan kabartma oluk. r: yarıçap (m) */
  halka(x, y, col, r = 1.15) { const s = this.halkalar.take(); s.x = x; s.y = y; s.r = r; s.col = col; s.t = 0; s.dur = 0.46; }

  /** Yürüyüş emri. sec: seçili birimlerin kayıtları (scene._getSelectedUnitSprites) · duzen: saf kurulur; değilse ordu şu anki duruşuyla gider */
  yuru(sec, wx, wy, fx, fy, { tight = false, hizli = false, duzen = true } = {}) {
    if (!sec.length) return;
    const S = this.scene, slots = duzen ? computeTacticalSlots(sec, wx, wy, fx, fy, { tight, scale: WORLD_SCALE }) : computeMarchSlots(sec, wx, wy, fx, fy, { scale: WORLD_SCALE }), o = this._al(), a = slots.arcInfo, N = this.nis, B = this.bek, X = this.gx, Y = this.gy;
    const cevrildi = duzen && N.kaynak && !S.formAim && N.n === slots.length && N.q > 0 && Math.hypot(N.wx - wx, N.wy - wy) < 2;       // çevirme önizlemesinden geliyor: her şey kaldığı yerden sürer
    const inen = !cevrildi && B.q > 0 && B.tur === 1 && Math.hypot(B.x - wx, B.y - wy) < 8 / this.scene.cameras.main.zoom;   // basılı tutarken inmeye başlamış sancak
    o.tip = 0; o.hizli = hizli; o.x = wx; o.y = wy; o.fx = a.fx; o.fy = a.fy; o.yon = Math.atan2(a.fy * FORM_ISO_Y / MY, a.fx / MX);
    o.once = cevrildi ? N.t : 0; o.tam = cevrildi || inen; o.yk = cevrildi ? N.yk : inen ? B.yk : YUK; o.dus = DUSUS * kis(o.yk / YUK, 0.5, 1); o.on = a.frontDep; o.yari = a.halfW; o.n = Math.min(AZ, slots.length); o.var = 0;
    this.rota.kur();
    let bx = 0, by = 0, bn = 0, enL = 0, enD = -1e9; const rx = -a.fy, ry = a.fx;
    for (let i = 0; i < o.n; i++) { X[i] = slots[i].wx; Y[i] = slots[i].wy; }
    this._yerlestir(X, Y, o.n, wx, wy);
    for (let i = 0; i < o.n; i++) {
      const s = slots[i], u = S.unitSprites.get(s.id), dx = s.wx - wx, dy = (s.wy - wy) / FORM_ISO_Y, lat = dx * rx + dy * ry, dep = dx * a.fx + dy * a.fy;
      o.id[i] = s.id; o.sx[i] = X[i]; o.sy[i] = Y[i]; o.sk[i] = kod(s.kind) | (lat > 0 ? 32 : 0); o.sv[i] = 0; o.sg[i] = Math.min(0.20, Math.hypot(dx / MX, (s.wy - wy) / MY) * 0.030);
      if (cevrildi) { o.kx[i] = N.X[i] - X[i]; o.ky[i] = N.Y[i] - Y[i]; }
      X[i] = o.la[i] = lat; Y[i] = o.de[i] = dep; o.cik[i] = 0; enL = Math.max(enL, Math.abs(lat)); enD = Math.max(enD, dep);
      if (u) { u.emir = o; bx += u.curX; by += u.curY; bn++; }
    }
    this._siniflar(o.U, o.n, o.sk, X, Y);
    o.uye = o.n; o.son = 1; o.cep = o.n > 2 ? 1 : 0; o.sol = o.solH = -a.halfW; o.sag = o.sagH = a.halfW; o.onH = a.frontDep; o.yanPay = a.halfW - enL; o.onPay = a.frontDep - enD;
    o.kay = cevrildi ? 1 : 0; o.bx = cevrildi ? N.sx : NaN;
    if (cevrildi) {                                    // yolun akışı, sancağın yeri ve önizlemenin açılması devredilir
      const q = N.yol; o.U.X.set(N.U.X); o.U.Y.set(N.U.Y); o.U.bayrak = N.U.bayrak; o.by = N.sy; o.P.set(q.P); o.L.set(q.L); o.pn = q.pn; o.boy = q.boy; o.hazir = q.hazir; o.bekler = q.bekler; o.il = q.il; o.yolT = q.yolT; o.pay = q.pay; o.gor = N.q; o.tohum = 1.3;
      if (this.rota.sahip === q) this.rota.sahip = o; q.bekler = false; N.devir = true; N.kapan = 0.001; N.kaynak = null;
    } else { this._yolKur(o, bx / bn, by / bn); o.pay = -1; if (inen) { o.gor = B.q; o.tohum = 1.3; } }
    B.q = 0; this._payi(o, wx, wy, o.sx, o.sy, o.n, 0);
  }

  /** Yol düzene girmeden biter: son parçanın üstüne düşen mevzilerin en gerideki; yana açılan kanatlar yolu kısaltmaz */
  _payi(o, x, y, X, Y, n, dt, cik = null) {
    const e = o.pn * 2, ux = (o.P[e - 2] - o.P[e - 4]) / MX, uy = (o.P[e - 1] - o.P[e - 3]) / MY, ul = Math.hypot(ux, uy) || 1; let p = 1;
    const en = 1.5 * kis(0.5 / (this.zoom || 0.5), 1, 2);
    for (let i = 0; i < n; i++) { if (cik && cik[i]) continue; const dx = (X[i] - x) / MX, dy = (Y[i] - y) / MY; if (Math.abs(dx * uy - dy * ux) < en * ul) p = Math.max(p, -(dx * ux + dy * uy) / ul + 0.9); }
    o.payH = p; o.pay = o.pay < 0 ? p : yaklas(o.pay, p, dt, 12);
  }

  /** Saldırı emri. tip: 1 birim, 2 yapı, 3 kurt ini · r: hedefin yerdeki yarıçapı (m) · ust: tepesi (px) */
  saldir(sec, tip, id, x, y, r, ust) {
    let bas = 0, kalk = -1; const e = this._emirli(tip, id), z = this.scene.cameras.main.zoom;
    for (const I of this.imlec) { if (I.q > 0.3 && I.tip === tip && I.id === id) { bas = 1; kalk = I.kalk; } I.q = 0; }
    for (const q of this.emirler) if (q.canli && q.tip === tip && q.hedef === id) q.ortak = true;           // hedef başına tek mühür: eskisinin yalnız yolu kalır
    const o = this._al(); let bx = 0, by = 0, bn = 0;
    o.bas = e && e.gor > 0.5 ? 2 : bas; o.tip = tip; o.hizli = false; o.hedef = id; o.x = x; o.y = y; o.r = r; o.ust = ust; o.once = 0; o.yk = 0; o.on = 0; o.n = Math.min(AZ, sec.length); o.var = 0; o.pay = o.payH = r + 0.5;
    for (let i = 0; i < o.n; i++) { const u = sec[i]; o.id[i] = u.id; o.sv[i] = 0; u.emir = o; bx += u.curX; by += u.curY; bn++; }
    this._yolKur(o, bx / bn, by / bn);
    if (tip === 1) { o.kalkH = this._kalkis(id, x, y, z); o.kalk = o.bas === 2 ? e.kalk : kalk < 0 ? o.kalkH : kalk; }
  }

  /** Bu hedefe verilmiş, seçili ordunun süren emri */
  _emirli(tip, id) { for (const e of this.emirler) if (e.canli && !e.bit && !e.ortak && e.tip === tip && e.hedef === id && (e.sec || e.t < 0.5)) return e; return null; }

  _al() {
    let o = this.emirler[0];
    for (const e of this.emirler) { if (!e.canli) { o = e; break; } if (e.t > o.t) o = e; }
    if (this.rota.sahip === o) this.rota.sahip = null;
    o.canli = true; o.t = 0; o.gor = 1; o.bit = 0; o.vurdu = false; o.sec = true; o.bak = 0; o.bos = 0; o.hedef = 0; o.il = 0; o.yolT = 0; o.hazir = o.bekler = false; o.bas = 0; o.ortak = o.tam = false; o.kalk = o.kalkH = o.uzer = o.uzerH = o.kay = 0; o.bx = NaN; o.tohum = (this.tohum = (this.tohum * 1.618 + 0.37) % 1) * 6;
    return o;
  }

  /** Aynı anda tek arama yürür: başka bir emrin araması sürüyorsa bu sırasını bekler (ciz → sıradaki) */
  _yolKur(o, x0, y0) {
    if (!Number.isFinite(x0)) { x0 = o.x; y0 = o.y; }
    o.hazir = false; const is = this.rota.sahip; o.bekler = !!is && is !== o && (is === this.nis.yol || (is.canli && !is.bit));
    if (o.bekler) { o.P[0] = x0; o.P[1] = y0; o.P[2] = o.x; o.P[3] = o.y; o.pn = 2; if (!this.rota.tg || this.rota.acik(x0, y0, o.x, o.y)) { o.bekler = false; this._yolBitti(o); } }
    else if (this.rota.baslat(o, x0, y0, o.x, o.y)) this._yolBitti(o);
  }

  _yolBitti(o) { const P = o.P, L = o.L; L[0] = 0; for (let i = 1; i < o.pn; i++) L[i] = L[i - 1] + Math.hypot((P[i * 2] - P[i * 2 - 2]) / MX, (P[i * 2 + 1] - P[i * 2 - 1]) / MY); o.boy = L[o.pn - 1]; o.il = 0; o.yolT = 0; o.hazir = true; o.bekler = false; if (!o.tip && o !== this.nis.yol) this._payi(o, o.x, o.y, o.sx, o.sy, o.n, 0); }

  /** Bekleyen ilk emrin yolunu başlatır */
  _yolSira() {
    if (this.nis.yol.bekler) { const o = this.nis.yol; this._yolKur(o, o.P[0], o.P[1]); return; }
    for (const o of this.emirler) if (o.canli && !o.bit && o.bekler) { this._yolKur(o, o.P[0], o.P[1]); return; }
  }

  // ---------------------------------------------------------------- düzenin yere oturması

  /** Kapalı (dağ, su, komşu bölge) mevziler, sunucudaki gibi (blitz.js → _resolveValidSlotPos) önce çevresinde, sonra merkeze doğru boş yere kayar: hiçbir askerin damgası kaybolmaz */
  _yerlestir(X, Y, n, cx, cy, ara = 62.5) {
    const R = this.rota, D = this.dolu; if (!R.tg) return; this.ara2 = ara * ara;
    const h = R.hucre(cx, cy), bolge = this.scene.hitTestZone(cx, cy); let var_ = false;
    for (let i = 0; i < n; i++) { D[i] = this._uygun(X[i], Y[i], bolge) ? 1 : 0; if (!D[i]) var_ = true; }
    if (!var_) return;
    for (let i = 0; i < n; i++) {
      if (D[i]) continue; const x = X[i], y = Y[i]; let ok = false;
      for (let hk = 1; hk <= 3 && !ok; hk++) for (let k = 0; k < 8 && !ok; k++) { const a = (i + k) * 0.785398; ok = this._dene(X, Y, n, i, x + Math.cos(a) * hk * 45, y + Math.sin(a) * hk * 45 * FORM_ISO_Y, bolge); }
      for (let t = 0.8; t > 0.1 && !ok; t -= 0.2) ok = this._dene(X, Y, n, i, cx + (x - cx) * t, cy + (y - cy) * t, bolge);
      for (let k = 1; k <= 24 && !ok; k++) { const a = i * 0.785398 + k * 0.62, r = (9 + k * 5.5) * WORLD_SCALE; ok = this._dene(X, Y, n, i, cx + Math.cos(a) * r, cy + Math.sin(a) * r * FORM_ISO_Y, bolge); }
      if (!ok) { const j = h < 0 ? -1 : R._yakin(h), c = R.tg.cell * WORLD_SCALE; if (j >= 0) { X[i] = (j % R.tg.cols + 0.5) * c; Y[i] = (((j / R.tg.cols) | 0) + 0.5) * c; } }
      D[i] = 1;
    }
  }

  /** Yürünür mü ve bu bölgede mi. acik: engelin dibindeki hücre de sayılmaz */
  _uygun(x, y, bolge, acik = 0) { const R = this.rota, h = R.hucre(x, y); return h >= 0 && !!R.bedel[h] && !(acik && R.bedel[h] > 1) && (bolge < 0 || R._bolge(h) === bolge); }

  _dene(X, Y, n, i, x, y, bolge) {
    if (!this._uygun(x, y, bolge)) return false;
    for (let j = 0; j < n; j++) if (this.dolu[j]) { const dx = X[j] - x, dy = (Y[j] - y) / FORM_ISO_Y; if (dx * dx + dy * dy < this.ara2) return false; }
    X[i] = x; Y[i] = y; return true;
  }

  /** Düzeni sınıflara ayırır: orta sütun (komutan, ön saf, okçular) ve iki kanat. lat sağa, dep ileri (dünya pikseli) */
  _siniflar(U, n, sk, lat, dep) {
    U.n = U.bayrak = 0; let sira = 0;
    for (const k of SIRA) for (let yan = k === 3 ? -1 : 0; yan < 2; yan += 2) {
      let c = 0, l = 0, d = 0;
      for (let i = 0; i < n; i++) if ((sk[i] & 15) === k && (k !== 3 || lat[i] > 0 === yan > 0)) { c++; l += Math.abs(lat[i]); d += dep[i]; }
      if (c) { const j = U.n++; U.k[j] = k; U.kanat[j] = k === 3 ? yan : 0; U.say[j] = c; U.lat[j] = l / c; U.dep[j] = d / c; U.v[j] = 0; U.X[j] = NaN; if (k !== 3) U.sira[j] = k === 0 && j && U.k[j - 1] === 1 ? sira - 1 : sira++; else U.sira[j] = 0; }
      if (k !== 3) break;
    }
  }

  /** Sınıf damgalarının bu yakınlıktaki yeri: ön cepheden geriye, birbirine binmeden dizilir (yerel eksen) */
  _sinifYer(U, on, yari) {
    const ad = 34 / this.zoom, ilk = on - 27 / this.zoom; let son = ilk, s0 = -1; U.arka = ilk; U.yan = yari;
    for (let j = 0; j < U.n; j++) {
      if (U.kanat[j]) { U.l[j] = U.kanat[j] * Math.max(U.lat[j], ad * 1.2); U.d[j] = Math.min(U.dep[j], ilk); U.yan = Math.max(U.yan, Math.abs(U.l[j]) + ad * 0.5); continue; }
      if (U.sira[j] !== s0) { son = s0 < 0 ? Math.min(U.dep[j], ilk) : Math.min(U.dep[j], son - ad); s0 = U.sira[j]; }
      U.d[j] = son; U.l[j] = 0; U.arka = Math.min(U.arka, son);
      if (j && !U.kanat[j - 1] && U.sira[j - 1] === s0) { U.l[j] = ad * 0.55; U.l[j - 1] = -ad * 0.55; }      // kalkanlı ve kılıçlı aynı safta yan yana
    }
  }

  /** Sınıf damgalarını yürünür zemine oturtur; yön ya da yakınlık değişince yeni yerine süzülür */
  _sinifKon(U, x, y, fx, fy, dt) {
    for (let j = 0; j < U.n; j++) { U.hx[j] = x - fy * U.l[j] + fx * U.d[j]; U.hy[j] = y + (fx * U.l[j] + fy * U.d[j]) * FORM_ISO_Y; }
    this._yerlestir(U.hx, U.hy, U.n, x, y, 27 / this.zoom);
    for (let j = 0; j < U.n; j++) if (U.X[j] !== U.X[j]) { U.X[j] = U.hx[j]; U.Y[j] = U.hy[j]; } else { U.X[j] = yaklas(U.X[j], U.hx[j], dt, 22); U.Y[j] = yaklas(U.Y[j], U.hy[j], dt, 22); }
  }

  /**
   * Uzaktan bakınca sancağın durduğu yer: tıklanan nokta, ya da orada damgaların üstüne biniyorsa hemen yanındaki (ekranda en çok 44 piksel ötedeki) ilk boş yer.
   * Hep tıklanan bölgenin yürünür zemininde kalır: "ordu nereye gidiyor" sorusuna yanlış cevap vermesin. Toplanma sancağının da üstüne binmez.
   */
  _bayrakYeri(U, cx, cy) {
    const z = this.zoom, k = this.sayfa.k.kumas_e, ku = kis(0.50 / z, 1, 3.4) * 1.12 * z, H = 2.06 * MY * ku, W = k.w * ku, B = k.h * ku, R = this.rota, bolge = this.scene.hitTestZone(cx, cy), me = store.players?.[store.myPlayerId];
    const tx = me && Number.isFinite(me.rallyWx) ? (me.rallyWx * WORLD_SCALE - cx) * z : 1e6, ty = me ? (me.rallyWy * WORLD_SCALE - cy) * z : 0; let en = 1e9, sec = 0;
    for (let j = 0; j < 17; j++) {
      const r = j ? (j < 9 ? 29 : 42) : 0, a = j * 0.785398, x = Math.cos(a) * r, y = Math.sin(a) * r, X = cx + x / z, Y = cy + y / z;
      if (j && R.tg && !(this._uygun(X, Y, bolge) && this._uygun(X - 8 / z, Y, bolge) && this._uygun(X + 8 / z, Y, bolge))) continue;
      let m = r * 0.55 - (j === U.bayrak ? 9 : 0);                                // yerini koruma payı: yakınlık ya da yön azıcık değişince zıplamasın
      for (let i = 0; i < U.n; i++) {
        const b = U.k[i] === 4 ? 22 : 19, sx = (U.hx[i] - cx) * z, sy = (U.hy[i] - cy) * z, sol = 1 - U.v[i];
        m += sol * (ortu(x, y - H, x + W, y - H + B, sx - b, sy - b * 0.64, sx + b, sy + b * 0.64) * 0.10 + ortu(x - 5, y - H + B, x + 5, y + 4, sx - b, sy - b * 0.64, sx + b, sy + b * 0.64) * 0.16);
      }
      m += ortu(x - 5, y - H, x + W, y + 5, tx - 14, ty - H * 1.3, tx + W, ty + 9) * 0.05;
      if (m < en) { en = m; sec = j; }
    }
    U.bayrak = sec; const r = sec ? (sec < 9 ? 29 : 42) : 0; this.nx = Math.cos(sec * 0.785398) * r / z; this.ny = Math.sin(sec * 0.785398) * r / z;
  }

  // ---------------------------------------------------------------- kare

  ciz(dt) {
    const S = this.scene, g = this.yer, h = this.hava, cam = S.cameras.main, z = cam.zoom;
    g.clear(); h.clear();
    if (store.mode !== 'playing') { for (const o of this.emirler) o.canli = false; return; }
    this.rota.kur();                                                               // maçın başında ve göl donunca ya da çözülünce bir kez hesaplar
    const is = this.rota.sahip; if (is && this.rota.adim(2600)) this._yolBitti(is); if (!this.rota.sahip) this._yolSira();
    const uzakta = z < 0.175; if (uzakta !== this.uzakta) { this.uzakta = uzakta; h.setDepth(uzakta ? 9450 : 4891); }     // uzak bakışta rozetler sınırların üstünde
    this.v = cam.worldView; this.zoom = z; this.zaman = S.time.now * 0.001;
    kabIsik(S, g, false); kabIsik(S, h, true);
    const n = S.dayNight?.night || 0, A = g.ortam, B = h.ortam; this.gece = n;                 // gece madeni parçalar meşale ışığı tutar: karanlık zeminden ayrılır
    if (n > 0) { A[0] *= 1 + 1.45 * n; A[1] *= 1 + 1.05 * n; A[2] *= 1 + 0.60 * n; B[0] *= 1 + 0.45 * n; B[1] *= 1 + 0.32 * n; B[2] *= 1 + 0.12 * n; }
    this.soluk = yaklas(this.soluk ?? 1, store.abilityAim ? 0.4 : 1, dt, 14);        // yetenek nişanı sürerken geri çekilir
    this.uzakta2 = z < (this.uzakta2 ? UZAK_GERI : UZAK); this.uzak = kis(this.uzak + (this.uzakta2 ? dt : -dt) / 0.16);      // sınıf damgasına geçiş
    this._tabanlar(dt);
    for (const o of this.emirler) if (o.canli) this._emir(o, dt);
    this._cevir(dt);
    this._bekle(dt);
    if (!IS_MOBILE) this._imlec(dt);
    this._halkalar(dt);
    if (z >= 0.075) this._sancaklar(dt);
    this._kesekler(dt);
    this._rozetler(dt);
    if (S.selBox) this._kutu(S.selBox);
  }

  _gorunur(x, y, m) { const v = this.v, p = m * MX; return x + p > v.x && x - p < v.right && y + p > v.y && y - p * 2.2 < v.bottom; }

  // ---------------------------------------------------------------- emir

  _emir(o, dt) {
    const S = this.scene, z = this.zoom, T = o.t + o.once; let bx = 0, by = 0, bn = 0, hiz = 0, canli = 0, sec = false, is_ = false, uye = 0, varan = 0, lo = 1e9, hi = -1e9, on = -1e9;
    o.t += dt;
    if (o.tip) this._hedefi(o, dt);
    for (let i = 0; i < o.n; i++) {
      if (o.cik[i] && o.sv[i] >= 1) continue;
      const u = S.unitSprites.get(o.id[i]);
      if (!u || u.emir !== o) { o.cik[i] = 1; o.sv[i] = Math.max(o.sv[i], 0.35); }      // düştü ya da başka emir aldı
      else {
        if (!sec && store.selectedUnitIds.has(u.id)) sec = true;
        if (!o.tip && o.sv[i] === 0) { const d = Math.hypot((u.curX - o.sx[i]) / MX, (u.curY - o.sy[i]) / MY); if (d < 0.5 || (o.t > 1.2 && d < 2.8 && u.state === 'idle' && u.vMs < 0.1)) { o.sv[i] = 0.001; o.var++; } }
        if (o.sv[i] === 0) { bx += u.curX; by += u.curY; bn++; hiz += u.vMs; canli++; if (u.state !== 'idle' || u.vMs > 0.1) is_ = true; }
        uye++; if (o.sv[i] > 0) varan++; if (!o.tip) { const l = o.la[i]; if (l < lo) lo = l; if (l > hi) hi = l; if (o.de[i] > on) on = o.de[i]; }
      }
      if (o.sv[i] > 0) o.sv[i] = Math.min(1, o.sv[i] + dt / 0.42);
    }
    o.sec = sec;
    // Asker eksildikçe (düştü, başka emir aldı) ön cephe kalanların önüne daralır, üç kişinin altında korlaşıp dağılır
    if (!o.tip && uye) {
      if (uye !== o.uye) { o.uye = uye; o.solH = lo - o.yanPay; o.sagH = hi + o.yanPay; o.onH = on + o.onPay; this._payi(o, o.x, o.y, o.sx, o.sy, o.n, 0, o.cik); }
      o.sol = yaklas(o.sol, o.solH, dt, 7); o.sag = yaklas(o.sag, o.sagH, dt, 7); o.on = yaklas(o.on, o.onH, dt, 7); o.cep = kis(o.cep + (uye > 2 ? dt : -dt) / 0.36);
    }
    // Emir, ordusu ve hedefi durdukça sürer (uzun kuşatmada mühür silinmez); herkes durup kaldıysa (dur emri, kapanan yol) kapanır
    o.bos = is_ || o.t < 1.5 ? 0 : o.bos + dt;
    if (!o.bit && (!canli || o.bos > (varan > uye * 0.7 ? 1.2 : 4))) o.bit = 0.001;      // birkaç asker mevzisine sığamadıysa sancak boşuna beklemez
    if (o.bit) { o.bit += dt / 0.34; if (o.bit >= 1) { o.canli = false; if (this.rota.sahip === o) this.rota.sahip = null; return; } }
    o.gor = kis(o.gor + (o.t < 1.6 || sec ? dt * 8 : -dt * 3.4));
    if (o.gor <= 0) return;
    const a = o.gor * this.soluk * (1 - o.bit);
    if (!o.tip && o.pay !== o.payH) o.pay = Math.abs(o.pay - o.payH) < 0.02 ? o.payH : yaklas(o.pay, o.payH, dt, 12);
    if (bn) this._yol(o, bx / bn, by / bn, hiz / bn, a, dt, o.U);
    if (o.tip) { if (!o.ortak) this._muhur(o, a, dt); return; }

    // Mevziler: ortadan dışa damgalanır, varan askerinki korlaşıp dağılır
    const uz = this.uzak, f = o.once > 0.25 ? Math.max(0, 1 - o.t * 4) : 0, son = o.var ? (o.son = yaklas(o.son, 1 - yumusak(varan / (uye || 1), 0.45, 0.95), dt, 9)) : 1;
    if (uz > 0 || z < UZAK_GERI) { this._sinifYer(o.U, o.on, o.yari); this._sinifKon(o.U, o.x, o.y, o.fx, o.fy, dt); this._bayrakYeri(o.U, o.x, o.y); }
    if (z >= 0.09 && this._gorunur(o.x, o.y, o.yari / MX + 5)) {
      if (o.kay) { o.kay = o.t < 0.3 ? Math.exp(-o.t * 24) : 0; }                    // çevirirken imlecin gerisinde kalan damga yerine süzülür
      if (uz < 1) {
        const kz = kis(0.50 / z, 1, 1.36);
        for (let i = 0; i < o.n; i++) if (o.sv[i] < 1) this._mevziUz(o.U, o.sx[i] + o.kx[i] * o.kay, o.sy[i] + o.ky[i] * o.kay, o.yon, o.sk[i], DAMGA[o.sk[i] & 15] * kz, T - o.sg[i], a, o.sv[i], f);
        if (o.cep > 0) this._cephe(o.x, o.y, o.fx, o.fy, o.on, o.yari, kz, T - 0.05, a * son * (1 - uz), f, o.sol, o.sag, 1 - o.cep);
      }
      if (uz > 0) {
        const U = o.U; for (let j = 0; j < U.n; j++) { let c = 0; for (let i = 0; i < o.n; i++) if (o.sv[i] > 0 && (o.sk[i] & 15) === U.k[j] && (!U.kanat[j] || (o.sk[i] & 32) > 0 === U.kanat[j] > 0)) c++; U.v[j] = yaklas(U.v[j], c / U.say[j], dt, 9); }
        this._duzenUzak(U, o.x, o.y, o.fx, o.fy, o.on, o.yon, T, a, f, o.cep > 0 ? son : 0, o.sol / o.yari, o.sag / o.yari, 1 - o.cep);
      }
    }
    // Sancak: gökten iner, saplanır, ordu varana dek dalgalanır, sonra çekilir. Uzaktan düzenin arkasında durur ki damgaları örtmesin
    if (!this._gorunur(o.x, o.y, 4)) return;
    const hx = o.x + this.nx * uz, hy = o.y + this.ny * uz; if (o.bx !== o.bx) { o.bx = hx; o.by = hy; } else { o.bx = o.kay || this.uzakta2 ? yaklas(o.bx, hx, dt, 14) : hx; o.by = o.kay || this.uzakta2 ? yaklas(o.by, hy, dt, 14) : hy; }
    const D = o.dus, q = o.t / D, c = o.bit, ku = kis(0.50 / z, 1, 3.4) * 1.12, y = q < 1 ? o.yk * (1 - q * q) : 0.55 * c * c;
    if (q >= 1 && !o.vurdu) { o.vurdu = true; this._darbe(o.bx, o.by, 1); }
    this._saplanma(o.bx, o.by, ku * 0.86, o.t - D, a);
    this._bayrak(0, o.bx, o.by, ku, renk(store.players?.[store.myPlayerId]?.color || '#3b82f6'), a * (o.tam ? 1 : kis(o.t * 30)), o.t - D, o.tohum, y, o.hizli ? 1.5 : 1, o.tam);
  }

  /** Yakın damga; uzaklaşırken kendi sınıfının iri damgasına kayıp onda erir */
  _mevziUz(U, X, Y, yon, k, b, t, a, v, f) {
    const q = this.uzak;
    if (q > 0) { const c = k & 15; for (let j = 0; j < U.n; j++) if (U.k[j] === c && (!U.kanat[j] || (k & 32) > 0 === U.kanat[j] > 0)) { const e = q * q * (3 - 2 * q); X += (U.X[j] - X) * e; Y += (U.Y[j] - Y) * e; break; } a *= 1 - q * q; }
    this._mevzi(X, Y, yon, k, b, 1, t, a, v, f);
  }

  /** Uzak bakışın düzeni: sınıf başına bir iri damga ve iri kalkanlardan ön cephe */
  _duzenUzak(U, x, y, fx, fy, on, yon, t, a, f, cephe, sol = -1, sag = 1, co = 0) {
    const q = this.uzak, z = this.zoom, e = yumusak(q, 0.25, 1), k = this.sayfa.k.damga; if (e <= 0 || k.bos) return;
    if (cephe > 0) this._cephe(x, y, fx, fy, on + 6 / z, U.yan, kis(0.50 / z, 1, 3.2), t - 0.05, a * cephe * e, f, sol * U.yan, sag * U.yan, co);
    for (let j = U.n - 1; j >= 0; j--) { const c = U.k[j], b = (c === 4 ? 44 : 38) * (IS_MOBILE ? 0.92 : 1) / (k.w * z) * (0.72 + 0.28 * e); this._mevzi(U.X[j], U.Y[j], yon, c, b, 1.16, t - 0.03 * j, a * e, yumusak(U.v[j], 0.7, 1) * 0.999, f); }
  }

  /** Bir mevzinin damgası: tunç levha + sınıf nişanı. b: boy çarpanı, ik: nişanın payı, t: inişinden beri (sn), v: varış 0..1, f: kilitlenme parlaması */
  _mevzi(x, y, yon, k, b0, ik, t, a, v, f) {
    if (t <= 0) return;
    const g = this.yer, K = this.sayfa.k, vr = vur(t), b = b0 * vr * (1 - 0.16 * v), al = a * kis(t * 22) * (1 - yumusak(v, 0.45, 1)), s = Math.max(f, Math.exp(-Math.max(0, t - 0.085) * 6)) * 1.2 + (v ? Math.max(0, 1 - v * 1.6) * 1.6 : 0), co = yumusak(v, 0.15, 1), yk = Math.max(0, vr - 1) * 0.9, bk = b0 > 1.45 ? b0 / 1.45 : 1;
    if (al < 0.01) return;
    g.renk(0x120a04, al * 0.42).tur(KAB.LEKE, 0, 0, 0.35).elips(x, y + 2 * bk, 0.60 * b);
    g.renk(0, al * 0.55 * (1 - co)).tur(KAB.GOLGE, 0.1).yerde(K.damga, x + (0.09 * bk + yk * GOLGE_X) * MX, y + 3 * bk + yk * GOLGE_Y * MY, b, yon);
    g.renk(this.krallik, al).tur(KAB.TAKIM, 0.45 + s, co).yerde(K.damga, x, y - yk * MY, b, yon);
    if (s > 0.05) g.renk(ALTIN, al * Math.min(0.5, s * 0.32)).tur(KAB.LEKE, 2, 0, 0).elips(x, y, 0.95 * b);
    const n = K[SIM[k & 15]], bi = b * ik; g.renk(0, al * 0.5 * (1 - co)).tur(KAB.GOLGE).yerde(n, x + 3.5 * bk, y + 2 * bk - yk * MY, bi, 0, bi * 1.22);
    g.renk(FILDISI, al).tur(KAB.ESYA, s * 0.6, co).yerde(n, x, y - bk - yk * MY, bi * 1.02, 0, bi * 1.24);
  }

  /**
   * Ön cephe: kalkan kalkana dizilmiş hat, uçları düşmana bakar. sol, sag: hattın bugünkü sınırları (asker eksildikçe daralır; dışarıda kalan kalkan korlaşıp dağılır), co: bütün hattın dağılması.
   * Hat açık zemine basar: kayanın dibine, köprüye ya da komşu bölgeye düşen kalkan bir iki adım geri çekilir, yine yer yoksa çizilmez (orada cepheyi kayanın kendisi tutar)
   */
  _cephe(x, y, fx, fy, on, yari, kz, t, a, f, sol = -yari, sag = yari, co = 0) {
    if (a < 0.01 || co >= 1) return;
    const g = this.yer, k = this.sayfa.k.cephe, n = kis(Math.round(yari * 2 / (0.66 * MX * kz)), 3, 30), rx = -fy, ry = fx, b = 0.86 * kz, R = this.rota, bolge = this.scene.hitTestZone(x, y), ara = yari * 2 / n;
    for (let gec = 0; gec < 2; gec++) for (let i = 0; i < n; i++) {
      const u = -1 + 2 * (i + 0.5) / n, tt = t - Math.abs(u) * 0.17; if (tt <= 0) continue;
      const lat = u * yari, c = Math.max(co, kis(Math.max(sol - lat, lat - sag) / ara)); if (c >= 1) continue;
      const dep = on + (1 - u * u) * 18, s = vur(tt), al = a * kis(tt * 22), dy = (-2 * u * 18) / yari; let X = x + rx * lat + fx * dep, Y = y + (ry * lat + fy * dep) * FORM_ISO_Y;
      if (R.tg) { let q = 0; while (q < 3 && !this._uygun(X, Y, bolge, 1)) { q++; X -= fx * 20; Y -= fy * 20 * FORM_ISO_Y; } if (q > 2) continue; }
      const yn = Math.atan2((fy - ry * dy) * FORM_ISO_Y / MY, (fx - rx * dy) / MX), yk = Math.max(0, s - 1) * 0.9;
      if (gec) g.renk(this.krallik, al).tur(KAB.TAKIM, 0.3 + Math.max(f, Math.exp(-Math.max(0, tt - 0.085) * 6)) * 1.1 + c, c).yerde(k, X, Y - yk * MY, b * s, yn);
      else g.renk(0, al * 0.62 * (1 - c)).tur(KAB.GOLGE, 0.05).yerde(k, X + (0.11 + yk * GOLGE_X) * MX, Y + 3 + yk * GOLGE_Y * MY, b * s * 1.04, yn);
    }
  }

  /** Yol: ordunun önünden hedefe akan oklar; ordu ilerledikçe arkadan kısalır */
  _yol(o, bx, by, hiz, a, dt, U = null) {
    if (!o.hazir || o.boy < 1.5) return;
    const P = o.P, L = o.L, g = this.yer, K = this.sayfa.k, sal = o.tip > 0, z = this.zoom; let en = 1e9, il = o.il;
    // Ordunun yoldaki yeri: bulunduğu yerin biraz gerisinden 14 m ilerisine bakılır, geri gitmez
    for (let i = 1; i < o.pn; i++) {
      if (L[i] < o.il - 1 || L[i - 1] > o.il + 14) continue;
      const x0 = P[i * 2 - 2] / MX, y0 = P[i * 2 - 1] / MY, dx = P[i * 2] / MX - x0, dy = P[i * 2 + 1] / MY - y0, l = L[i] - L[i - 1] || 1e-6, q = kis(((bx / MX - x0) * dx + (by / MY - y0) * dy) / (l * l)), d = Math.hypot(bx / MX - x0 - dx * q, by / MY - y0 - dy * q);
      if (d < en) { en = d; il = L[i - 1] + l * q; }
    }
    o.il = Math.max(o.il, il); o.yolT += dt;
    const uz = o.tip ? 0 : this.uzak, kz = kis(0.56 / z, 1, 5.6), son = o.boy - o.pay - (0.4 * kz - o.pay) * uz, bas = o.il + 1.1, uzun = son - bas; if (uzun < 0.4) return;
    const ar = Math.max(1.02 * kz, uzun / (IS_MOBILE ? 44 : 80)), b = 0.88 * kz, tur0 = this.zaman * (o.hizli ? 5.2 : 2.5) * Math.sqrt(kz) / ar, sira = Math.floor(tur0) % 3, akis = tur0 % 1, ucu = bas + o.yolT * Math.max(48, uzun * 4.5);
    const g0 = Math.min(ar * 1.3, uzun * 0.28), g1 = Math.min(ar * (0.7 - 0.4 * uz), uzun * 0.18), k = sal ? K.ok_kor : K.ok, tur = sal ? KAB.ESYA : KAB.TAKIM, rgb = sal ? BEYAZ : this.krallik, v = this.v, m = 60 * kz;
    // Ezilmiş toprak şerit: yerinde durur, sona bağlıdır
    const ki = z > 0.30 ? 1 : kis(0.40 / z, 1, 3); if (z > 0.11) { let i = o.pn - 1; for (let d = son + 0.35; d > bas - 0.2; d -= 1.22 * ki) { while (i > 1 && L[i - 1] > d) i--; if (d > ucu) continue; const q = (d - L[i - 1]) / (L[i] - L[i - 1] || 1), x = P[i * 2 - 2] + (P[i * 2] - P[i * 2 - 2]) * q, y = P[i * 2 - 1] + (P[i * 2 + 1] - P[i * 2 - 1]) * q; if (x < v.x - m || x > v.right + m || y < v.y - m || y > v.bottom + m) continue; g.renk(BEYAZ, a * 0.80 * kis((d - bas + 0.4) / 1.6) * kis((ucu - d) * 0.6)).tur(KAB.ESYA).yerde(K.iz, x, y, 0.92 * ki, Math.atan2((P[i * 2 + 1] - P[i * 2 - 1]) / MY, (P[i * 2] - P[i * 2 - 2]) / MX), 0.86 * ki); } }
    for (let gec = 0; gec < 2; gec++) {
      let i = o.pn - 1, say = 0;
      for (let d = son - (1 - akis) * ar; d > bas; d -= ar, say++) {
        if (o.hizli && (say + sira) % 3 === 2) continue;                           // acil yürüyüş: çift çift koşan oklar (sıra akışla kayar, desen sıçramaz)
        while (i > 1 && L[i - 1] > d) i--;
        let uc = kis((d - bas) / g0) * kis((son - d) / g1) * kis((ucu - d) * 0.5); if (uc < 0.02) continue;
        const q = (d - L[i - 1]) / (L[i] - L[i - 1] || 1), x = P[i * 2 - 2] + (P[i * 2] - P[i * 2 - 2]) * q, y = P[i * 2 - 1] + (P[i * 2 + 1] - P[i * 2 - 1]) * q;
        if (x < v.x - m || x > v.right + m || y < v.y - m || y > v.bottom + m) continue;
        if (uz > 0 && U && (uc *= 1 - uz * this._damgada(U, x, y)) < 0.02) continue;
        const yn = this._yolYon(o, i, d), nabiz = 0.5 + 0.5 * Math.cos((d - this.zaman * 9) * 0.62), s = b * (0.94 + 0.10 * nabiz * nabiz);
        if (gec) {
          g.renk(rgb, a * uc).tur(tur, sal ? 0.55 + 0.75 * nabiz * nabiz : 0).yerde(k, x, y - 1.5 * kz, s, yn);
          const par = 0.95 * nabiz ** 3 * (1 - 0.35 * this.gece) * (1 - uz) + (0.42 + 0.70 * nabiz * nabiz) * uz;      // uzakta oklar hiç sönmez: gece ve karda da yol okunur
          if (!sal && par > 0.03) g.renk(ALTIN, a * uc).tur(KAB.ISIK, par).yerde(k, x, y - 1.5 * kz, s, yn);      // hedefe koşan parıltı
        }
        else { if (uz > 0) g.renk(0x140b05, a * uc * 0.50 * uz).tur(KAB.LEKE, 0, 0, 0.3).elips(x, y, 0.74 * s, yn); g.renk(0, a * uc * 0.62).tur(KAB.GOLGE, 0.05).yerde(k, x + 6 * kz, y + 2.4 * kz, s * 1.03, yn); }
      }
    }
  }

  /** Uzak düzende bu nokta bir sınıf damgasının üstünde mi (0..1): yol düzenin içine dek sürer, okları damgalara binmez */
  _damgada(U, x, y) {
    const z = this.zoom; let en = 0;
    for (let j = 0; j < U.n; j++) { const d = Math.hypot((U.X[j] - x) * z, (U.Y[j] - y) * z * 1.35), b = U.k[j] === 4 ? 36 : 32; en = Math.max(en, kis((b + 8 - d) / 8) * (1 - U.v[j])); }
    return en;
  }

  /** Yol yönü: köşede iki parçanın arasında yumuşakça döner */
  _yolYon(o, i, d) {
    const L = o.L, y = parcaYon(o.P, i), q = (d - L[i - 1]) / (L[i] - L[i - 1] || 1), j = q > 0.5 ? i + 1 : i - 1;
    if (j < 1 || j >= o.pn) return y;
    let f = parcaYon(o.P, j) - y; f = Math.atan2(Math.sin(f), Math.cos(f)); return y + f * Math.abs(q - 0.5);
  }

  // ---------------------------------------------------------------- saldırı

  /** Hedefin yeri ve yaşayıp yaşamadığı */
  _hedefi(o, dt) {
    const S = this.scene;
    if (o.tip === 1) { const u = S.unitSprites.get(o.hedef); if (u) { o.x = u.curX; o.y = u.curY; } else if (!o.bit) o.bit = 0.001; }
    else if ((o.bak -= dt) <= 0) {
      o.bak = 0.25; let var_ = false;
      if (o.tip === 2) { for (const s of store.structures || []) if (s.id === o.hedef && s.hp > 0) { var_ = true; break; } } else for (const d of store.wolfDens || []) if (d.z === o.hedef && !d.dead) { var_ = true; break; }
      if (!var_ && !o.bit) o.bit = 0.001;
    }
    const e = o.pn * 2; if (o.hazir && e) { o.P[e - 2] = o.x; o.P[e - 1] = o.y; o.L[o.pn - 1] = o.L[o.pn - 2] + Math.hypot((o.x - o.P[e - 4]) / MX, (o.y - o.P[e - 3]) / MY); o.boy = o.L[o.pn - 1]; }
  }

  /** Saldırı mührü. Gökten iner ya da imlecin altındaki soğuk mühür havalanıp kızışarak çakılır; emir sürdükçe hedefin üstünde bekler */
  _muhur(o, a, dt) {
    if (!this._gorunur(o.x, o.y, o.r + 4)) return;
    const u = o.tip === 1 ? this.scene.unitSprites.get(o.hedef) : null, t = o.t, D = 0.12, q = t / D, c = o.bit, ust = u ? u.h + 16 : o.ust;
    if (q >= 1 && !o.vurdu) { o.vurdu = true; this._darbe(o.x, o.y, 0.8, KORLU); this.scene.spawnBurst(o.x, o.y - o.ust * 0.5, 0xffa04a, 8); }
    if (o.tip === 1 && (o.bak -= dt) <= 0) { o.bak = 0.18; o.kalkH = this._kalkis(o.hedef, o.x, o.y, this.zoom, o.kalkH); }
    o.kalk = yaklas(o.kalk, o.kalkH, dt, o.kalkH > o.kalk ? 11 : 3); o.uzer = kis(o.uzer + (o.uzerH ? dt : -dt) / 0.12); o.uzerH = 0;
    // Boy: gökten 1,55 → 1; soğuk ya da eski mühürden önce kalkar (1,3), sonra vurur
    const s = q >= 1 ? 1 - 0.10 * Math.exp((D - t) * 15) * Math.cos((t - D) * 38) : o.bas ? 0.86 + (o.bas > 1 ? 0.14 : 0) + 0.42 * Math.sin(Math.min(1, q / 0.6) * 1.5708) - (q > 0.6 ? 0.36 * ((q - 0.6) / 0.4) ** 2 : 0) : 1.6 - 0.6 * q * q;
    const sic = Math.exp(-Math.max(0, t - D) * 1.7) * (q < 1 ? q : 1), kor = o.bas === 1 ? yumusak(t, 0.015, 0.15) : 1, kal = 1 - 0.10 * yumusak(t, 1.4, 2.2);
    const dal = q < 1 ? 1 - q * q * q : yumusak(t, 0.34, 0.80);                       // mühür hedefe dalar, çakılır, sonra bekleme yüksekliğine kalkar
    this._muhurCiz(o.x, o.y, o.r, ust, o.tip, o.kalk * dal, s, s * kal * (1 + 0.07 * o.uzer), a * (o.bas ? 1 : kis(q * 1.6)), kor, sic + 0.5 * o.uzer, c, (q < 1 && !o.bas ? 0.7 * (1 - q * q) : 0) + 0.2 + t * 0.10, t);
  }

  /** Mührün ekrandaki boyu (dikte parçanın çarpanı): yakında gerçek boy, uzakta en az px piksel */
  _muhurBoy(tip) { const k = this.sayfa.k.capraz; return k.bos ? 1 : Math.max(tip === 1 ? 0.84 : 1.06, (tip === 1 ? 60 : 68) * (IS_MOBILE ? 0.86 : 1) / (k.w * this.zoom)); }

  /**
   * Yerde dişli demir halka, tepede ucu hedefi gösteren kılıçlı mühür. kalk: can çubuklarının üstüne çıkma (px); sr, sb: halkanın ve mührün boyu;
   * kor: 0 soğuk demir … 1 kızgın; sic: vuruşun sıcaklığı; c: dağılma; yn: halkanın dönüşü
   */
  _muhurCiz(x, y, r, ust, tip, kalk, sr, sb, al, kor, sic, c, yn, t) {
    const g = this.yer, h = this.hava, K = this.sayfa.k, z = this.zoom, px = 1 / z, nb = 0.5 + 0.5 * Math.sin(t * 5.2), kr = Math.max(1, (tip === 1 ? 66 : 84) / (2 * r * MX * z)), b = r * 1.02 * kr * sr * (1 + 0.10 * c), isi = (0.55 + 0.75 * nb) * kor + 1.1 * sic, ak = kis(sic * sic * sic * 0.55), kg = Math.max(1, 0.42 / z);
    g.renk(0x0c0402, al * 0.42).tur(KAB.LEKE, 0, 0, 0.45).elips(x, y + 2, 1.02 * b);
    if (kor > 0) g.renk(KORLU, al * kor * (0.24 + 0.10 * nb + 0.34 * sic)).tur(KAB.LEKE, 2, 0, 0).elips(x, y, 1.35 * b);
    g.renk(0, al * 0.6 * (1 - c)).tur(KAB.GOLGE, 0.05).yerde(K.muhur, x + 7 * kg, y + 3 * kg, b, yn);
    g.renk(BEYAZ, al).tur(KIZGIN, isi, c, kor, ak).yerde(K.muhur, x, y, b, yn);
    // Askerde halkanın ön yarısı üst katmanda yinelenir: kalabalığın içinde de hedefin ayağını çevreler (yapıda ve inde kaya, duvar öndedir: yalnız yerde)
    if (tip === 1) {
      if (kor > 0) h.renk(KORLU, al * kor * (1 - c)).tur(KAB.OYUK, 1.35 + 0.45 * nb + 0.2 * sic, 0, 0.60, 0.84).elips(x, y, 1.20 * b, 1.5708);      // demirin altındaki kor yatağı: önde en parlak, yanlara doğru söner
      h.renk(0, al * 0.45 * (1 - c)).tur(KAB.GOLGE, 0.05); this._onYari(h, K.muhur, x + 3 * kg, y + 3 * kg, b, yn);
      h.renk(BEYAZ, al).tur(KIZGIN, Math.min(2, isi + 0.55 * kor), c, kor, Math.max(ak, 0.20 * kor)); this._onYari(h, K.muhur, x, y, b, yn);
    }
    const k = K.capraz; if (k.bos) return;
    // Mührün ucu hedefin can çubuğunun üstüne değer; kalabalıkta yukarı kalkar, aradaki boşlukta kor oklar hedefe akar
    const B = this._muhurBoy(tip) * sb, dip = y - ust - 6 * px - kalk - c * 14 * px - (AZALT ? 0 : (1 + Math.sin(t * 3.1)) * 1.8 * px * kis(t * 2)), my = dip - (k.h - k.ay) * B;
    if (kalk > 9 * px && kor > 0.3) {
      const ok = K.ok_kor, bo = 34 * px / ok.w, yol = kalk + 9 * px, n = kalk > 22 * px ? 2 : 1, f = AZALT ? 0.5 : (t * 1.5) % 1;
      for (let i = 0; i < n; i++) {
        const p = (i + f) / n, Y = dip + p * yol, e = al * kor * Math.min(1, p * 5, (1 - p) * 5);
        h.renk(KORLU, e * 0.55).tur(KAB.LEKE, 2, 0, 0).elips(x, Y, 26 * px / MX, 0, 19 * px / MY);
        h.renk(0, e * 0.8).tur(KAB.GOLGE, 0.1); this._cevrik(h, ok, x + 2 * px, Y + 2.5 * px, bo * 1.08, 0, 1);
        h.renk(BEYAZ, e).tur(KIZGIN, 2, 0, 1, 0.38); this._cevrik(h, ok, x, Y, bo, 0, 1);
      }
    }
    if (kor > 0) h.renk(KORLU, al * kor * (0.20 + 0.05 * nb + 0.45 * sic)).tur(KAB.LEKE, 2, 0, 0).elips(x, my, k.w * 0.66 * B / MX, 0, k.w * 0.66 * B / MY);
    h.renk(0, al * 0.66 * (1 - c)).tur(KAB.GOLGE, 0.3).dik(k, x + 3.5 * px, my + 4.5 * px, B * 1.03);
    h.renk(BEYAZ, al).tur(KIZGIN, isi * 0.95, c, kor, ak).dik(k, x, my, B);
  }

  /** Yere yatan halkanın ekranda öne (aşağı) bakan yarısı: çapasından geçen yatay çizgiyle kesilir */
  _onYari(g, k, x, y, b, yon) {
    if (k.bos) return;
    const c = Math.cos(yon), s = Math.sin(yon), U = k.uv, l = -k.ax * b, r = l + k.w * b, t = -k.ay * b, d = t + k.h * b, X = this.kX, Y = this.kY, A = this.kU, B = this.kV; let n = 0;
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) & 3, ax = i === 1 || i === 2 ? r : l, ay = i > 1 ? d : t, bx = j === 1 || j === 2 ? r : l, by = j > 1 ? d : t, p = s * ax + c * ay, q = s * bx + c * by, au = ax === l ? U[0] : U[2], av = ay === t ? U[1] : U[3];
      if (p >= 0) { X[n] = c * ax - s * ay; Y[n] = p; A[n] = au; B[n++] = av; }
      if (p >= 0 !== q >= 0) { const e = p / (p - q), mx = ax + (bx - ax) * e, my = ay + (by - ay) * e; X[n] = c * mx - s * my; Y[n] = 0; A[n] = au + ((bx === l ? U[0] : U[2]) - au) * e; B[n++] = av + ((by === t ? U[1] : U[3]) - av) * e; }
    }
    if (n < 3) return; if (g.n + 9 > g.cap) g.alloc(g.cap * 2);
    g._eks(c, s, false); const m = MY / MX;
    for (let i = 1; i < n - 1; i++) { g._k(x + X[0], y + Y[0] * m, A[0], B[0], 0); g._k(x + X[i], y + Y[i] * m, A[i], B[i], 0); g._k(x + X[i + 1], y + Y[i + 1] * m, A[i + 1], B[i + 1], 0); }
  }

  /**
   * Mühür, arkasındaki askerlerin can çubuklarından en azına binecek kadar kalksın (dünya pikseli; ekranda en çok KALK piksel: hedefinden kopmaz).
   * simdi: bugünkü yükseklik; azıcık daha iyi bir yer için inip kalkmasın
   */
  _kalkis(id, x, y, z, simdi = -1) {
    const k = this.sayfa.k.capraz; if (k.bos || z < 0.2) return 0;
    this.zoom = z; const M = this.kB, h = this.scene.unitSprites.get(id), B = this._muhurBoy(1), en = k.w * B * 0.44 + 14 * kis(1 / z, 0.85, 2.15), boy = k.h * B, dip = y - (h ? h.h : 60) - 16 - 6 / z, ad = KALK / 4 / z;
    for (let i = 0; i < 5; i++) M[i] = i * 0.35 - (simdi >= 0 && Math.abs(simdi - i * ad) < ad * 0.5 ? 0.8 : 0);
    for (const u of this.scene.unitSprites.values()) {
      if (u.id === id || !u.spr.visible || Math.abs(u.curX - x) > en) continue;
      const c = dip - (u.curY - u.h - 13);                                       // çubuğun mühür ucundan yüksekliği
      if (c > -2 - KALK / z && c < boy + KALK / z) for (let i = 0; i < 5; i++) if (c > i * ad - 2 && c < i * ad + boy) M[i]++;
    }
    let e = 0; for (let i = 1; i < 5; i++) if (M[i] < M[e]) e = i;
    return e * ad;
  }

  /** İmleç düşmanın üstündeyken aynı mühür soğuk durur: "buna saldırılır". Emir zaten verilmişse yenisi çizilmez, süren mühür canlanır. Seçili ordu yoksa görünmez */
  _imlec(dt) {
    const S = this.scene, p = S.input.activePointer; this.imlecBak -= dt;
    const acik = store.selectedUnitIds.size > 0 && !S.formAim && !S.selBox && !store.abilityAim && !store.tool && !store.demolishMode && !store.rallyPlacementMode && !p.isDown && !p.wasTouch && !S._fpAsleep;
    let I = null;
    if (acik && p.manager?.isOver !== false) {
      const A = this.aday;
      if (this._altinda(p.worldX, p.worldY, A)) {
        const e = this._emirli(A.tip, A.id);
        if (e) e.uzerH = 1;
        else {
          for (const q of this.imlec) if (q.q > 0 && q.id === A.id && q.tip === A.tip) I = q;
          if (!I) { I = this.imlec[0].q <= this.imlec[1].q ? this.imlec[0] : this.imlec[1]; I.q = 0; I.id = A.id; I.tip = A.tip; this.imlecBak = 0; }      // öbürü yerinde söner
          if (this.imlecBak <= 0) { this.imlecBak = 0.18; I.kalkH = A.tip === 1 ? this._kalkis(A.id, A.x, A.y, this.zoom, I.q ? I.kalkH : -1) : 0; if (!I.q) I.kalk = I.kalkH; }
          I.x = A.x; I.y = A.y; I.r = A.r; I.ust = A.ust;
        }
      }
    }
    for (const q of this.imlec) {
      q.q = kis(q.q + (q === I ? dt / 0.12 : -dt / 0.10)); if (q.q <= 0) continue;
      const e = q.q * (2 - q.q); q.kalk = yaklas(q.kalk, q.kalkH, dt, q.kalkH > q.kalk ? 11 : 3); this._muhurCiz(q.x, q.y, q.r, q.ust, q.tip, q.kalk, 1.18 - 0.32 * e + (q === I ? 0 : 0.10 * (1 - e)), 0.86 * (0.72 + 0.28 * e), e, 0, 0, 0, 0.2, this.zaman);
    }
  }

  /** Noktadaki düşman (select.js → _issueCommandAt ile aynı sıra; bellek ayırmaz) */
  _altinda(x, y, A) {
    const S = this.scene, R = Math.max(32, 26 / Math.max(0.25, this.zoom)); let en = 1, var_ = false;
    if (this.zoom < 0.11) return false;
    for (const u of S.unitSprites.values()) { if (!u.spr.visible || !S._isHostileOwner(u.ownerId)) continue; const d = Math.hypot(x - u.curX, y - (u.curY - u.h * 0.42)) / R; if (d <= en) { en = d; var_ = true; A.tip = 1; A.id = u.id; A.x = u.curX; A.y = u.curY; A.r = hedefR(u); A.ust = u.h + 16; } }
    for (const s of store.structures || []) {
      if (!S._isHostileOwner(s.ownerId) || s.hp <= 0) continue;
      const o = isCamp(s.code) ? 0.5 : 0, gx = s.gx + o, gy = s.gy + o, X = (gx - gy) * Math.SQRT1_2 * LX * WORLD_SCALE, Y = (gx + gy) * Math.SQRT1_2 * LY * WORLD_SCALE, r = yapiR(s.code) * MX, T = s.code === 99 ? 175 : o ? 105 : 122;
      if (Math.abs(x - X) > r || y > Y + r * 0.5 || y < Y - T) continue;
      const d = Math.min(Math.hypot((x - X) / r, (y - Y) / (r * 0.7)), 0.8); if (d <= en) { en = d; var_ = true; A.tip = 2; A.id = s.id; A.x = X; A.y = Y; A.r = yapiR(s.code); A.ust = T + 8; }
    }
    if (!var_) for (const d of store.wolfDens || []) { if (d.dead) continue; const X = d.wx * WORLD_SCALE, Y = d.wy * WORLD_SCALE; if (Math.hypot(X - x, Y - 22 - y) < 138) { var_ = true; A.tip = 3; A.id = d.z; A.x = X; A.y = Y; A.r = 1.9; A.ust = 100; } }
    return var_;
  }

  // ---------------------------------------------------------------- basılı tutup cepheyi çevirme

  /**
   * S.formAim sürdükçe düzen canlı döner. Bırakınca (kapan) yön oku ileri atılıp dağılır; emir bu önizlemeden doğduysa (devir) damgalar, sancak ve yol emre geçer,
   * doğmadıysa hepsi 0,14 sn'de çekilir. Seçim bu sırada boşalırsa (Esc) çevirme iptal olur.
   */
  _cevir(dt) {
    const S = this.scene, N = this.nis, o = N.yol; let F = S.formAim;
    if (F && !store.selectedUnitIds.size) F = S.formAim = null;
    if (F && F !== N.kaynak) {                                                     // yeni çevirme: düzen bir kez kurulur, sonra yalnız döner
      const sec = S._getSelectedUnitSprites(), B = this.bek; N.kaynak = F; N.n = 0; N.kapan = 0; N.devir = false; N.q = 0; N.wx = F.wx; N.wy = F.wy;
      N.tb = B.q > 0 && B.tur === 1 ? B.t : 0; N.q = N.tb ? B.q : 0; B.q = 0;       // sancak basılı tutarken inmeye başladı: kaldığı yerden iner
      if (sec.length) {
        const L = computeTacticalSlots(sec, 0, 0, 0, 1, { scale: WORLD_SCALE }); let bx = 0, by = 0; this.rota.kur();
        N.n = Math.min(AZ, L.length); N.on = L.arcInfo.frontDep; N.yari = L.arcInfo.halfW; N.t = 0; N.sx = NaN;
        for (let i = 0; i < N.n; i++) { N.id[i] = L[i].id; N.lat[i] = -L[i].wx; N.dep[i] = L[i].wy / FORM_ISO_Y; N.sk[i] = kod(L[i].kind) | (N.lat[i] > 0 ? 32 : 0); N.X[i] = NaN; }
        this._siniflar(N.U, N.n, N.sk, N.lat, N.dep);
        for (const u of sec) { bx += u.curX; by += u.curY; }
        if (this.rota.sahip === o) this.rota.sahip = null;
        o.x = F.wx; o.y = F.wy; o.tip = 0; o.hizli = false; o.pay = o.payH = -1; o.bx = bx / sec.length; o.by = by / sec.length; o.il = 0; this._yolKur(o, o.bx, o.by);
      }
    }
    if (F) { const l = Math.hypot(F.fx, F.fy) || 1; N.fx = F.fx / l; N.fy = F.fy / l; N.aimed = F.aimed; }
    else if (N.kaynak) { N.kaynak = null; if (N.n && !N.kapan) { N.kapan = 0.001; N.devir = false; } }
    if (N.kapan) { N.kapan += dt / (N.devir ? 0.20 : 0.14); if (N.kapan >= 1) { N.kapan = N.n = N.q = 0; if (this.rota.sahip === o) this.rota.sahip = null; o.bekler = false; } }
    if (!N.n) return;
    const kp = N.kapan; N.t += dt; N.tb += dt; if (!kp) N.q = Math.min(1, N.q + dt / 0.10);
    const a = N.q * (1 - kp) * this.soluk, z = this.zoom, uz = this.uzak, kz = kis(0.50 / z, 1, 1.36), fx = N.fx, fy = N.fy, rx = -fy, ry = fx, yon = Math.atan2(fy * FORM_ISO_Y / MY, fx / MX), e = 1 - Math.exp(-dt * 24), g = this.yer, K = this.sayfa.k, X = N.hx, Y = N.hy;
    if (uz > 0 || z < UZAK_GERI) { this._sinifYer(N.U, N.on, N.yari); this._sinifKon(N.U, N.wx, N.wy, fx, fy, dt); }
    if (!N.devir) {
      for (let i = 0; i < N.n; i++) { X[i] = N.wx + rx * N.lat[i] + fx * N.dep[i]; Y[i] = N.wy + (ry * N.lat[i] + fy * N.dep[i]) * FORM_ISO_Y; }
      this._yerlestir(X, Y, N.n, N.wx, N.wy);
      for (let i = 0; i < N.n; i++) {
        if (N.X[i] !== N.X[i]) { N.X[i] = X[i]; N.Y[i] = Y[i]; } else { N.X[i] += (X[i] - N.X[i]) * e; N.Y[i] += (Y[i] - N.Y[i]) * e; }      // askerler yeni yerine kayar, ok imleçle aynı karede döner
        if (uz < 1) this._mevziUz(N.U, N.X[i], N.Y[i], yon, N.sk[i], DAMGA[N.sk[i] & 15] * kz, N.t - Math.min(0.14, Math.hypot(N.lat[i], N.dep[i]) / MX * 0.02), a, 0, 0);
      }
      if (o.pn) this._payi(o, N.wx, N.wy, N.X, N.Y, N.n, dt);
      if (o.hazir) this._yol(o, o.bx, o.by, 0, a, dt, N.U);
      if (N.n > 2 && uz < 1) this._cephe(N.wx, N.wy, fx, fy, N.on, N.yari, kz, N.t, a * (1 - uz), 0);
      if (uz > 0) this._duzenUzak(N.U, N.wx, N.wy, fx, fy, N.on, yon, N.t, a, 0, N.n > 2 ? 1 : 0);
      if (uz > 0) this._bayrakYeri(N.U, N.wx, N.wy); const hx = N.wx + this.nx * uz, hy = N.wy + this.ny * uz; if (N.sx !== N.sx) { N.sx = hx; N.sy = hy; } else { N.sx = yaklas(N.sx, hx, dt, 14); N.sy = yaklas(N.sy, hy, dt, 14); }
      N.yk = asiliYk(N.tb, this.zaman) + kp * 0.5;
      this._bayrak(0, N.sx, N.sy, kis(0.50 / z, 1, 3.4) * 1.12, this.krallik, a, N.t + 1, 1.3, N.yk, 1.1);
    }
    // Yön oku cephenin önünde ileri geri yoklar; emir verilince ileri atılıp korlaşarak dağılır
    const atil = N.devir ? 1 - (1 - kp) ** 3 : 0, ao = N.devir ? N.q * this.soluk * (1 - yumusak(kp, 0.45, 1)) : a, co = N.devir ? yumusak(kp, 0.25, 1) : 0, kf = kis(0.50 / z, 1, 2.3), kn = kz + (kf - kz) * uz;
    const uc = (N.on + 10 / z * uz) / MX * 0.86 + (1.95 + 1.25 * atil + (AZALT || N.devir ? 0 : 0.10 * Math.sin(this.zaman * 5.5))) * kn, nb = 0.5 + 0.5 * Math.sin(this.zaman * 5.5), Xo = N.wx + Math.cos(yon) * uc * MX, Yo = N.wy + Math.sin(yon) * uc * MY, b = (N.aimed ? 1.10 : 0.92) * kn * vur(N.t) * (1 + 0.12 * atil);
    g.renk(0x120a04, ao * 0.45 * (1 - co)).tur(KAB.LEKE, 0, 0, 0.25).elips(Xo, Yo + 3, 1.25 * b, yon);
    if (atil > 0) g.renk(ALTIN, ao * 0.5 * (1 - kp)).tur(KAB.LEKE, 2, 0, 0).elips(Xo, Yo, 1.5 * b);
    g.renk(0, ao * 0.62 * (1 - co)).tur(KAB.GOLGE, 0.05).yerde(K.yon, Xo + 9 * kn, Yo + 4 * kn, b * 1.02, yon);
    g.renk(this.krallik, ao).tur(KAB.TAKIM, 0.35 + 0.9 * nb + 1.2 * atil, co).yerde(K.yon, Xo, Yo - 2, b, yon);
  }

  /** Basılı tutma sürerken: düzen → sancak gökten inmeye başlar (bırakılırsa oradan saplanır, sürerse çevirmeye geçer); kutu ve yapı → tunç köşeler parmağın çevresinde kapanır */
  _bekle(dt) {
    const S = this.scene, B = this.bek; if (S.holdState && (!S.holdState.ptr.isDown || S.time.now - S.holdState.t0 > S.holdState.dur + 40)) S._clearHold();      // scene.js bunu eski halkayla birlikte yapıyordu
    const H = S.holdState, gec = H ? S.time.now - H.t0 : 0, ac = !!H && gec > 70 && H.ptr.isDown;
    if (ac) { const v = this.v, z = this.zoom; if (!B.q) B.t = 0; B.tur = H.tur || 2; B.x = v.x + H.x / z; B.y = v.y + H.y / z; B.p = kis((gec - 70) / Math.max(60, H.dur - 70)); B.t += dt; }
    B.q = kis(B.q + (ac ? dt / 0.05 : -dt / 0.10)); if (B.q <= 0) return;
    if (B.tur === 1) { B.yk = asiliYk(B.t, this.zaman); this._bayrak(0, B.x, B.y, kis(0.50 / this.zoom, 1, 3.4) * 1.12, this.krallik, B.q * this.soluk, 1.2 + B.t, 1.3, B.yk, 1.2); return; }
    const p = 1 - (1 - B.p) ** 2, yari = (B.tur === 3 ? 62 - 24 * p : 48 - 31 * p) / this.zoom;
    this._koseler(B.x - yari, B.y - yari, B.x + yari, B.y + yari, (B.tur === 3 ? 22 : 15) / this.zoom, B.q, 0.15 + 0.5 * p);
  }

  // ---------------------------------------------------------------- seçim: birimin altındaki taban

  _tabanlar(dt) {
    const g = this.yer, K = this.sayfa.k, z = this.zoom, kz = kis(0.42 / z, 1, 1.55), me = store.myPlayerId;
    this.krallik = renk(store.players?.[me]?.color || '#3b82f6');
    if (z < 0.11) return;
    const nb = 0.5 + 0.5 * Math.sin(this.zaman * 3.6);
    for (const u of this.scene.unitSprites.values()) {
      const sec = u.selRing.visible, on = u.prevRing.visible, sus = u.halkaRenk;
      if (!sec && !on && !sus && !(u.hal > 0)) continue;
      const var_ = sec || on;
      if (var_ && !u.halV) { u.halT = 0; u.halV = true; u.halY = NaN; } else if (!var_) u.halV = false;
      u.halT = (u.halT || 0) + dt; u.hal = kis((u.hal || 0) + (var_ ? dt / 0.07 : -dt / 0.13));
      if (!u.spr.visible || (!sus && u.hal <= 0)) continue;
      const hedef = Math.atan2((u.dirY ?? u.fy) / MY, (u.dirX ?? u.fx) / MX);
      if (u.halY !== u.halY) u.halY = hedef; else { let f = hedef - u.halY; f = Math.atan2(Math.sin(f), Math.cos(f)); u.halY += f * (1 - Math.exp(-dt * 11)); }
      const x = u.curX, y = u.curY + 2, buyuk = u.heroic, k = buyuk ? K.halka_b : K.halka, t = u.halT - (u.id % 6) * 0.012, s = var_ ? (t > 0 ? vur(t) : 1.5) : 1 + 0.18 * (1 - u.hal), al = sus ? 1 : u.hal * kis(var_ ? t * 26 : 1), b = (buyuk ? 0.86 : (TABAN[u.kind] || 1) * kz) * (sus && !var_ ? 1 : s) * (on && !sec ? 1.05 + 0.05 * nb : 1);
      if (al < 0.01) continue;
      const isi = var_ ? 0.45 + 0.35 * nb + 1.3 * Math.exp(-Math.max(0, t - 0.085) * 7) : 0.1;
      g.renk(0x100904, al * 0.36).tur(KAB.LEKE, 0, 0, 0.3).elips(x, y + 1, (buyuk ? 1.10 : 0.60) * b);
      if (var_) g.renk(ALTIN, al * (0.10 + 0.32 * Math.exp(-Math.max(0, t - 0.085) * 6))).tur(KAB.LEKE, 2, 0, 0).elips(x, y, (buyuk ? 1.3 : 0.8) * b);
      g.renk(0, al * 0.55).tur(KAB.GOLGE, 0.05).yerde(k, x + 4, y + 2.5, b * 1.02, u.halY);
      if (sus && buyuk) g.renk(sus, al).tur(BOYALI, 0.10 + isi * 0.18); else g.renk(this.krallik, al).tur(KAB.TAKIM, isi);
      g.yerde(k, x, y, b, u.halY);
    }
  }

  // ---------------------------------------------------------------- olay halkası, darbe, kesek

  _halkalar(dt) {
    const g = this.yer; if (!this.halkalar.count) return;
    for (let i = 0; i < HALKA; i++) {
      const s = this.halkalar.items[i]; if (!s.live) continue;
      s.t += dt; if (s.t >= s.dur) { this.halkalar.drop(s); continue; }
      const p = s.t / s.dur, e = 1 - (1 - p) ** 3, r = s.r * (0.45 + 0.70 * e) * kis(0.42 / this.zoom, 1, 3), a = kis(s.t * 30) * this.soluk, k = this.sayfa.k.halka_b, b = r * 2 * MX / k.w, co = yumusak(p, 0.35, 1);
      if (!this._gorunur(s.x, s.y, r)) continue;
      g.renk(s.col, a * 0.42 * (1 - p) ** 2).tur(KAB.LEKE, 2, 0, 0).elips(s.x, s.y, r * 1.25);
      g.renk(0, a * 0.5 * (1 - co)).tur(KAB.GOLGE, 0.05).yerde(k, s.x + 5, s.y + 3, b, p * 0.5);
      g.renk(s.col, a).tur(KAB.TAKIM, 0.5 + 1.4 * (1 - p), co).yerde(k, s.x, s.y, b, p * 0.5);
    }
  }

  /** Ağır bir şey yere saplandı: kesek, toz, ışık. guc: 1 = sancak */
  _darbe(x, y, guc, isik = 0) {
    if (this.zoom >= 0.13 && this._gorunur(x, y, 2)) sfx.heavy?.();                 // tok saplanma sesi, sancağın yere değdiği karede
    if (this.zoom < 0.2 || !this._gorunur(x, y, 2)) return;
    const n = (IS_MOBILE ? 5 : 10) * guc | 0;
    for (let i = 0; i < n; i++) { const s = this.kesekler.take(), a = (i + Math.random()) / n * 6.283, v = (1.4 + Math.random() * 2.0) * guc; s.x = x + Math.cos(a) * 6; s.y = y + Math.sin(a) * 4; s.z = 0.05; s.vx = Math.cos(a) * v; s.vy = Math.sin(a) * v; s.vz = (2.2 + Math.random() * 2.4) * Math.sqrt(guc); s.b = 0.45 + Math.random() * 0.65; s.k = i & 3; s.t = 0; }
    this.scene.spawnBurst(x, y - 2, isik ? 0xb08a5c : 0xc9ae7c, 5);
  }

  _kesekler(dt) {
    if (!this.kesekler.count) return;
    const g = this.yer, h = this.hava, k = this.sayfa.k.kesek;
    for (let i = 0; i < KESEK; i++) {
      const s = this.kesekler.items[i]; if (!s.live) continue;
      s.t += dt; if (s.t > 0.95) { this.kesekler.drop(s); continue; }
      if (s.z > 0 || s.vz > 0) { s.vz -= 15 * dt; s.z += s.vz * dt; s.x += s.vx * dt * MX; s.y += s.vy * dt * MY; if (s.z <= 0) { s.z = 0; if (s.vz < -2.2) { s.vz *= -0.3; s.vx *= 0.45; s.vy *= 0.45; } else s.vz = 0; } }
      const a = kis((0.95 - s.t) / 0.25);
      g.renk(0, a * 0.45).tur(KAB.LEKE, 0, 0, 0.2).elips(s.x + s.z * GOLGE_X * MX, s.y + s.z * GOLGE_Y * MY, 0.13 * s.b);
      h.renk(BEYAZ, a).tur(KAB.ESYA).dik(k, s.x, s.y - s.z * MY, s.b, s.k);
    }
  }

  /** Sancağın saplandığı yarık: önce kor, sonra soğuk toprak */
  _saplanma(x, y, b, t, a) {
    if (t < 0) return;
    const g = this.yer, k = this.sayfa.k.yarik, s = b * (0.72 + 0.28 * (1 - Math.exp(-t * 26))), i = Math.exp(-t * 3.2), z = this.zoom; if (z < 0.2) return;
    g.renk(0x120a05, a * 0.45).tur(KAB.LEKE, 0, 0, 0.1).elips(x, y, 0.85 * s);
    if (i > 0.03) g.renk(ALTIN, a * i * 0.75).tur(KAB.LEKE, 2, 0, 0).elips(x, y, 1.6 * s);
    g.renk(0, a * 0.5).tur(KAB.GOLGE).yerde(k, x + 6, y + 2, s, 0.4); g.renk(BEYAZ, a).tur(KAB.ESYA, 0.06 + 1.5 * i).yerde(k, x, y, s, 0.4);
  }

  // ---------------------------------------------------------------- sancak ve kumaş

  /**
   * tip 0 emir mızrağı, 1 toplanma sancağı, 2 şifa sancağı. t: saplanalı (sn; eksi: düşüyor), yk: yerden yüksekliği (m), ruz: rüzgâr, tam: kumaş zaten açıktı, ack: açıklık (1 altı: düşük bayrak)
   * Kumaş saplanınca açılır; direk çarpmanın titremesini alır.
   */
  _bayrak(tip, x, y, b, col, a, t, faz, yk, ruz = 1, tam = false, ack = 1) {
    if (a < 0.01) return;
    const g = this.yer, h = this.hava, K = this.sayfa.k, d = tip === 0 ? K.direk_e : tip === 1 ? K.direk_t : K.direk_s, k = tip === 0 ? K.kumas_e : tip === 1 ? K.kumas_t : K.kumas_s, H = tip === 0 ? 2.06 : tip === 1 ? 2.74 : 2.36;
    if (d.bos) return;
    const tit = t > 0 && !AZALT ? 0.12 * Math.exp(-t * 6.5) * Math.sin(t * 52) : 0, acik0 = tip === 2 || (tam && t < 0) ? 1 : t < 0 ? 0.42 : 1 - (tam ? 0.20 * Math.sin(Math.min(1, t * 12) * 1.5708) : 0.58) * Math.exp(-t * 8) * Math.cos(t * 13), acik = acik0 * ack, guc = ruz * (1 + (t > 0 ? 1.1 * Math.exp(-t * 3.4) : 0.6)) * (AZALT ? 0.5 : 1), kalk = tam ? (t < 0 ? 0 : 0.25 * Math.min(1, t * 10) * Math.exp(-t * 7)) : t < 0 ? 0.55 : 0.35 * Math.exp(-t * 7), Y = y - yk * MY, ey = tit * H * MY * b;
    // Yere düşen gölge: yükseldikçe kayar ve solar
    const sx = x + yk * GOLGE_X * MX, sy = y + yk * GOLGE_Y * MY, ga = a * 0.52 * (1 - kis(yk / 4));
    g.renk(0, ga).tur(KAB.GOLGE, 0.1).golge(d, sx, sy, b); g.renk(0, ga).tur(KAB.GOLGE, 0.2); this._kumas(g, k, tip, sx + (tip === 2 ? 0 : 3 * b), sy - H * MY * b, sy, b, guc, faz, acik, kalk, true);
    h.renk(BEYAZ, a).tur(KAB.ESYA); this._egik(h, d, x, Y, b, tit);
    h.renk(col, a).tur(KUMAS, 0); this._kumas(h, k, tip, x + ey + (tip === 2 ? 0 : 3 * b), Y - H * MY * b, Y, b, guc, faz, acik, kalk, false);
  }

  /** Dikilen parça, dibinden eg kadar yatık */
  _egik(g, k, x, y, b, eg) {
    if (k.bos) return;
    const l = x - k.ax * b, r = l + k.w * b, t = y - k.ay * b, al = t + k.h * b, U = k.uv, e = eg * k.ay * b, f = -eg * (k.h - k.ay) * b;
    g._eks(1, 0, false); g._dort(l + e, t, r + e, t, r + f, al, l + f, al, U[0], U[1], U[2], U[3]);
  }

  /**
   * Dalgalanan kumaş: enine (tip 0, 1: direğe soldan bağlı) ya da boyuna (tip 2: yukarıdan asılı) şeritlere bölünür.
   * Kıvrım içeri dışarı salınır; 45° kamerada bu, ekranda yukarı aşağı kaymadır. Eğimi gölgelendiriciye köşelerle gider. golge: aynı biçim yere yatar
   */
  _kumas(g, k, tip, x, y, taban, b, guc, faz, acik, kalk, golge) {
    if (k.bos) return;
    const N = this.zoom < 0.3 ? 6 : 12, asili = tip === 2, U = k.uv, w = k.w * b, hh = k.h * b, zt = this.zaman * (asili ? 2.6 : 5.4) + faz, dal = asili ? 3.6 : 5.6, A = (asili ? 0.075 : 0.135) * guc * b;
    let ax = 0, ay = 0, cx = 0, cy = 0, e0 = 0, g0 = 0, p0 = 0, v0 = 0;
    g._eks(1, 0, false);
    for (let i = 0; i <= N; i++) {
      const u = i / N, f1 = u * dal - zt, f2 = f1 * 1.9 + 1.4, br = asili ? u : u ** 0.75, d = A * br * (Math.sin(f1) + 0.38 * Math.sin(f2)), eg = 0.42 * guc * br * (Math.cos(f1) + 0.70 * Math.cos(f2)), go = kis(0.62 + 0.38 * Math.sin(f1 + 0.6) * br), egB = kis(eg * 0.5 + 0.5), uv = asili ? U[1] + (U[3] - U[1]) * u : U[0] + (U[2] - U[0]) * u;
      let bx, by, dx, dy;                          // bu dilimin iki ucu
      if (asili) { const sal = A * 0.5 * br * Math.sin(f1 * 0.7 + 0.5) * MX, yy = y - k.ay * b + hh * u + d * MY; bx = x - k.ax * b + sal; dx = bx + w; by = yy; dy = yy + A * 14 * br * Math.sin(zt * 0.5); }
      else { const xx = x + (w * u - k.ax * b) * acik * (1 - 0.05 * guc), yy = y - k.ay * b + d * MY - kalk * u * MY * b + 5 * b * u * u; bx = xx; dx = xx + A * 6 * br * Math.sin(f1 - 0.5); by = yy; dy = yy + hh + A * 9 * br * Math.sin(f1 - 0.55); }
      if (golge) { const h1 = Math.max(0, taban - by), h2 = Math.max(0, taban - dy); bx += h1 * GOLGE_X * MX / MY; by = taban + h1 * GOLGE_Y; dx += h2 * GOLGE_X * MX / MY; dy = taban + h2 * GOLGE_Y; }
      if (i) {
        const ek = asili ? 0.5 : egB, eo = asili ? 0.5 : e0, yk = asili ? egB : 0.5, yo = asili ? e0 : 0.5;
        if (g.n + 6 > g.cap) g.alloc(g.cap * 2);
        if (asili) {
          g.ek(eo, yo, g0); g._k(ax, ay, U[0], v0, 0); g._k(cx, cy, U[2], v0, 0); g.ek(ek, yk, go); g._k(dx, dy, U[2], uv, 0);
          g.ek(eo, yo, g0); g._k(ax, ay, U[0], v0, 0); g.ek(ek, yk, go); g._k(dx, dy, U[2], uv, 0); g._k(bx, by, U[0], uv, 0);
        } else {
          g.ek(eo, yo, g0); g._k(ax, ay, p0, U[1], 0); g.ek(ek, yk, go); g._k(bx, by, uv, U[1], 0); g._k(dx, dy, uv, U[3], 0);
          g.ek(eo, yo, g0); g._k(ax, ay, p0, U[1], 0); g.ek(ek, yk, go); g._k(dx, dy, uv, U[3], 0); g.ek(eo, yo, g0); g._k(cx, cy, p0, U[3], 0);
        }
      }
      ax = bx; ay = by; cx = dx; cy = dy; e0 = egB; g0 = go; p0 = v0 = uv;
    }
    g.ek();
  }

  /** Toplanma sancağı, ek şifa sancakları ve yeni yer seçilirken imleçteki sancak */
  _sancaklar(dt) {
    const S = this.scene, me = store.players?.[store.myPlayerId]; if (!me) return;
    const B = Array.isArray(me.banners) ? me.banners : null, R = (store.config?.mechanics?.RALLY_HEAL_RADIUS || 85) / LX, z = this.zoom, ku = kis(0.46 / z, 1, 2.8), g = this.yer, gece = S.dayNight?.night || 0;
    let kale = store.rallyPlacementMode; if (!kale && store.selectedStructIds.size === 1) for (const s of store.structures) if (s.code === 99 && s.ownerId === store.myPlayerId && store.selectedStructIds.has(s.id)) kale = true;
    const Y = this.yeni, G = this.giden; if (Y.t > 0) Y.t -= dt;
    for (let i = 0, n = Math.min(SANCAK, 1 + (B ? B.length : 0)); i < n; i++) {
      const b = i ? B[i - 1] : null, s = this.sancak[i]; let x = (i ? b.wx : me.rallyWx) * WORLD_SCALE, y = (i ? b.wy : me.rallyWy) * WORLD_SCALE, fx = Number.isFinite(me.rallyFx) ? me.rallyFx : 0, fy = Number.isFinite(me.rallyFy) ? me.rallyFy : 1;
      if (!i && Y.t > 0) { if (Math.hypot(x - Y.x, y - Y.y) < 6) Y.t = 0; else { x = Y.x; y = Y.y; fx = Y.fx; fy = Y.fy; } }      // yeni yer basıldığı karede geçerli; sunucu 1,5 sn içinde onaylamazsa sancak eski yerine döner
      if (!Number.isFinite(x) || !Number.isFinite(y) || (x === 0 && y === 0)) continue;
      if (Math.abs(s.x - x) < 6 && Math.abs(s.y - y) < 6) { s.x = x; s.y = y; }       // sunucunun yuvarladığı aynı nokta
      if (s.x !== x || s.y !== y) {
        const ilk = s.x !== s.x && this.zaman - (this.acilis ?? (this.acilis = this.zaman)) < 3; s.el = !i && Y.t > 0; s.t = ilk ? 9 : s.el ? -SOKUS : -DUSUS; s.vurdu = ilk;
        if (!i && s.x === s.x) { G.x = s.x; G.y = s.y; G.t = 1; }
        s.x = x; s.y = y;
      }
      s.t += dt; if (s.t >= 0 && !s.vurdu) { s.vurdu = true; this._darbe(x, y, 1.1); if (!i) this.halka(x, y, 0xe5c168); }
      if (!this._gorunur(x, y, R + 1)) continue;
      const buz = (i ? b.terrain : me.rallyTerrain) === 'ice', nb = 0.5 + 0.5 * Math.sin(this.zaman * (kale ? 5 : 1.8) + i * 1.3), a = s.el ? 1 : kis((s.t + DUSUS) * 26), yq = s.t < 0 ? 1 + s.t / (s.el ? SOKUS : DUSUS) : 1;
      if (buz) this._buz(x, y, R, nb);
      else g.renk(ALTIN, (0.15 + 0.06 * nb + 0.12 * gece + (kale ? 0.16 : 0)) * a).tur(KAB.LEKE, 2, 0, 0).elips(x, y, (i ? 1.7 : 2.0) + 0.1 * nb);
      const kb = (i ? 0.70 : 0.92) * Math.min(ku, 1.7) * (kale && !i ? 1.06 + 0.05 * nb : 1), yn = Math.atan2(fy / MY, fx / MX);
      g.renk(0x100904, 0.45 * a).tur(KAB.LEKE, 0, 0, 0.2).elips(x, y + 2, 0.95 * kb);
      if (!i) { g.renk(0, 0.55 * a).tur(KAB.GOLGE, 0.05).yerde(this.sayfa.k.kaide, x + 6, y + 3, kb, yn); g.renk(this.krallik, a).tur(KAB.TAKIM, 0.30 + 0.25 * nb + (kale ? 0.9 * nb : 0) + 1.5 * Math.exp(-Math.max(0, s.t) * 3)).yerde(this.sayfa.k.kaide, x, y, kb, yn); }
      else { g.renk(0, 0.5 * a).tur(KAB.GOLGE).yerde(this.sayfa.k.yarik, x + 5, y + 2, 0.62, i); g.renk(BEYAZ, a).tur(KAB.ESYA, 0.05 + 1.5 * Math.exp(-Math.max(0, s.t) * 3)).yerde(this.sayfa.k.yarik, x, y, 0.62, i); }
      this._bayrak(i ? 2 : 1, x, y, ku * (i ? 0.86 : 0.94), this.krallik, a * (0.55 + 0.45 * this.soluk), s.t, i * 1.7, s.t >= 0 ? 0 : s.el ? (1 - yq * yq) * 0.42 + 5.2 * yq * (1 - yq) * (1 - yq * 0.4) : YUK * (1 - yq * yq), 1, s.el);
    }
    // Taşınan sancak eski yerinden sökülüp çekilir
    if (G.t > 0) { G.t -= dt / 0.22; const q = kis(G.t); if (q > 0 && this._gorunur(G.x, G.y, 3)) { g.renk(this.krallik, q).tur(KAB.TAKIM, 0.4, 1 - q).yerde(this.sayfa.k.kaide, G.x, G.y, 0.92 * Math.min(ku, 1.7), 1); this._bayrak(1, G.x, G.y, ku * 0.94, this.krallik, q, 2, 0, 0.9 * (1 - q) ** 2, 1.4); } }
    this._yerSec(dt, ku);
  }

  /**
   * Yer seçimi: sancak imleçte asılı bekler, tabanın burnu taburun bakacağı yönü gösterir. Dikilemeyecek yerde bayrak düşer, altında kızgın demir çarpı "olmaz" der.
   * Yine de basılırsa (hayS) çarpı havalanıp yere çakılır, ak kora vurur, sancak geri teper; sonra hepsi korlaşıp dağılır ya da imlece döner
   */
  _yerSec(dt, ku) {
    const S = this.scene, g = this.yer, hv = this.hava, K = this.sayfa.k, z = this.zoom, p = S.input.activePointer, ac = store.rallyPlacementMode && !IS_MOBILE && !p.wasTouch, red = this.hayS > 0;
    if (red) { this.hayS = Math.max(0, this.hayS - dt / RET); if (!this.hayV && RET * (1 - this.hayS) >= 0.085) { this.hayV = true; this._darbe(this.hayX, this.hayY, 1.2, KORLU); S.spawnBurst(this.hayX, this.hayY - 10, 0xffa04a, 9); } if (!this.hayS && ac) { this.hayKx = this.hayX - p.worldX; this.hayKy = this.hayY - p.worldY; } }
    this.hayalet = kis(this.hayalet + (red ? dt / 0.05 : ac ? dt / 0.12 : -dt / 0.16));
    if (this.hayalet <= 0) { this.hayR = 0; return; }
    if (ac && !this.hayS) { const c = Math.exp(-dt * 20); this.hayKx *= c; this.hayKy *= c; this.hayX = p.worldX + this.hayKx; this.hayY = p.worldY + this.hayKy; }
    const olur = !red && this.dikilir(this.hayX, this.hayY), ret = this.hayR = kis(this.hayR + (olur ? -dt / 0.12 : dt / (red ? 0.03 : 0.12))), t = red ? RET * (1 - this.hayS) : 9, kapan = !ac && !red;
    const vr = red ? vur(t) : 1, tep = red && !AZALT ? Math.exp(-Math.max(0, t - 0.085) * 6.5) * Math.sin(t * 46) * kis(t * 14) : 0, ak = red ? Math.exp(-Math.max(0, t - 0.085) * 4.2) * kis(t * 14) : 0;
    const e = kapan && ret > 0.5 ? 1 : this.hayalet, co = kapan && ret > 0.5 ? 1 - this.hayalet : 0, x = this.hayX + tep * 13 / z, y = this.hayY, b = ku * (0.98 + 0.05 * Math.sin(this.zaman * 5)), yn = Math.atan2(this.dfy / MY, this.dfx / MX);
    g.renk(0x100904, 0.4 * e * (1 - co)).tur(KAB.LEKE, 0, 0, 0.2).elips(x, y, 0.8 * ku);
    g.renk(ALTIN, 0.35 * e * (1 - ret)).tur(KAB.LEKE, 2, 0, 0).elips(x, y, 1.1 * b);
    if (ret < 1) { g.renk(0, 0.5 * e * (1 - ret)).tur(KAB.GOLGE, 0.05).yerde(K.halka, x + 5, y + 3, b, yn); g.renk(this.krallik, e * (1 - ret)).tur(KAB.TAKIM, 0.8).yerde(K.halka, x, y, b, yn); }
    if (ret > 0) {                                                               // yapının üstünde de görünsün: üst katmanda
      const X = this.hayX, r = e * ret, c = b * (1.22 - 0.24 * ret) * (red ? vr : 1), yk = red ? Math.max(0, vr - 1) * 3.4 : 0, nb = 0.5 + 0.5 * Math.sin(this.zaman * 5.2);
      hv.renk(0x0c0402, 0.45 * r * (1 - co)).tur(KAB.LEKE, 0, 0, 0.4).elips(X, y + 2, 1.1 * b);
      hv.renk(KORLU, (0.32 + 0.6 * ak) * r * (1 - co)).tur(KAB.LEKE, 2, 0, 0).elips(X, y, (1.4 + 0.9 * ak) * b);
      hv.renk(0, 0.62 * r * (1 - co)).tur(KAB.GOLGE, 0.05).yerde(K.yasak, X + (6 / z * 0.6) + yk * GOLGE_X * MX, y + 3 + yk * GOLGE_Y * MY, c, 0);
      hv.renk(BEYAZ, r).tur(KIZGIN, 0.9 + 0.5 * nb + 0.6 * ak, co, ret, 0.8 * ak).yerde(K.yasak, X, y - yk * MY, c, 0);
    }
    this._bayrak(1, x, y, ku * 0.94, this.krallik, e * (1 - co) * (1 - 0.35 * ret * (red ? 0 : 1)), red && t > 0.085 ? t - 0.085 : 1.2, 0.7, (red ? 0.92 + 0.55 * ak : 0.42 + 0.5 * ret) + (AZALT || red ? 0 : 0.06 * Math.sin(this.zaman * 4)), 1.15 - 0.75 * ret, red, 1 - 0.5 * ret);
  }

  /** En yakın yapıya ya da ine kalan boşluk (harita birimi): server/blitz.js → _minPlazaStructMargin */
  _yapiPayi(x, y) {
    let en = 1e9;
    for (const s of store.structures || []) { if (s.hp <= 0 || store.players?.[s.ownerId]?.eliminated) continue; const o = isCamp(s.code) && s.code !== 99 ? 0.5 : 0, gx = s.gx + o, gy = s.gy + o; en = Math.min(en, Math.hypot((gx - gy) * Math.SQRT1_2 * LX - x / WORLD_SCALE, (gx + gy) * Math.SQRT1_2 * LY - y / WORLD_SCALE) - (s.code === 99 ? 23 : o ? 15.5 : 9.5)); }
    for (const d of store.wolfDens || []) en = Math.min(en, Math.hypot(d.wx - x / WORLD_SCALE, d.wy - y / WORLD_SCALE) - (d.dead ? 18 : 22));
    return en;
  }

  /**
   * Toplanma sancağı buraya neden dikilemez: 0 dikilir, 1 bizim toprak değil, 2 dağ ya da su, 3 yapının dibi, 4 tabura yer yok.
   * Sunucuyla aynı kural: handleSetRallyPoint kabul eder, ama hemen ardından _isPlazaCrowded dar bulursa sancağı ana meydana geri atar (4 ve 3'ün bir kısmı). İki adıma da bakılır.
   * dfx, dfy: taburun bakacağı yön (kaleden dışarı)
   */
  engel(x, y) {
    const S = this.scene, zi = S.hitTestZone(x, y); if (zi < 0 || store.zoneOwners?.[zi] !== store.myPlayerId) return 1;
    let kx = x, ky = y; for (const s of store.structures || []) if (s.code === 99 && s.ownerId === store.myPlayerId) { kx = (s.gx - s.gy) * Math.SQRT1_2 * LX * WORLD_SCALE; ky = (s.gx + s.gy) * Math.SQRT1_2 * LY * WORLD_SCALE; break; }
    let fx = x - kx, fy = y - ky, l = Math.hypot(fx, fy);
    if (l <= 8 * WORLD_SCALE) {                                                    // kalenin tam üstü: bölgenin cephesi (blitz.js → _getZoneFrontAngle)
      const C = store.continent, Z = C?.zones, q = Z?.[zi]; fx = 0; fy = 0;
      if (q) { for (const n of q.neighbors || []) { const k = Z[n], d = k ? Math.hypot(k.cx - q.cx, k.cy - q.cy) : 0; if (d > 1) { fx += (k.cx - q.cx) / d; fy += (k.cy - q.cy) / d; } } if (Math.hypot(fx, fy) < 0.05) { fx = C.worldW * 0.5 - q.cx; fy = C.worldH * 0.5 - q.cy; } } else fy = 1;
      l = Math.hypot(fx, fy) || 1;
    }
    fx = this.dfx = fx / l; fy = this.dfy = fy / l;
    if (this.rota.kapali(x, y)) return 2;
    if (this._yapiPayi(x, y) < 14) return 3;
    for (let i = 0; i < 4; i++) {
      const lat = i === 0 ? -16 : i === 1 ? 16 : 0, dep = i === 2 ? 10 : i === 3 ? -10 : 0, X = x + (-fy * lat + fx * dep) * WORLD_SCALE, Y = y + (fx * lat + fy * dep) * FORM_ISO_Y * WORLD_SCALE;
      if (S.hitTestZone(X, Y) < 0 || this.rota.kapali(X, Y) || this._yapiPayi(X, Y) < 6.5) return 4;
    }
    return 0;
  }

  dikilir(x, y) { return !this.engel(x, y); }

  /** Sancak dikilmek isteniyor (select.js). Olursa hayalet o karede havalanıp saplanır; olmazsa kızgın çarpı yere çakılır. Döner: engel numarası, 0: dikildi */
  dik(x, y) {
    const n = this.engel(x, y), Y = this.yeni;
    if (n) { this.hayX = x; this.hayY = y; this.hayS = 1; this.hayV = false; return n; }
    Y.x = x; Y.y = y; Y.fx = this.dfx; Y.fy = this.dfy; Y.t = 1.5; this.hayalet = this.hayS = 0; return 0;
  }

  /** Buz üstündeki sancak: şifa yok, soğuk öldürür. Bölgenin kenarında kızgın uçlu demir kazıklar */
  _buz(x, y, R, nb) {
    const g = this.yer, k = this.sayfa.k.kazik, n = 18;
    g.renk(0xff4a34, 0.10 + 0.06 * nb).tur(KAB.LEKE, 1.2, 0, 0.75).elips(x, y, R);
    for (let i = 0; i < n; i++) { const a = i / n * 6.2832, X = x + Math.cos(a) * R * MX, Y = y + Math.sin(a) * R * MY; g.renk(0, 0.5).tur(KAB.GOLGE).golge(k, X, Y, 0.86); g.renk(BEYAZ, 1).tur(KAB.ESYA, 0.8 + 0.9 * nb).dik(k, X, Y, 0.86, 0, i & 1); }
  }

  // ---------------------------------------------------------------- ordu rozetleri (uzak bakış)

  /** S._rozet: { n, L: kümeler, ac: 0..1 açılma, kalk: askerlerin üstüne kalkma (px/yakınlık) } (units.js her karede yazar) */
  _rozetler(dt) {
    const R = this.scene._rozet, tik = ++this.rzTik, z = this.zoom;
    this.geri = yaklas(this.geri, store.abilityAim || store.abilityHint ? 1 : 0, dt, 13);
    if (R && R.n && R.ac > 0) for (let i = 0; i < R.n; i++) {
      const c = R.L[i]; if (!c.ekranda) continue;
      let r = null, bos = null;
      for (let j = 0; j < ROZET && !r; j++) { const q = this.rz[j]; if (!q.canli) { if (!bos) bos = q; } else if (q.id === c.unitIds[0]) r = q; }
      for (let m = 1; m < c.unitIds.length && m < 14 && !r; m++) for (let j = 0; j < ROZET; j++) { const q = this.rz[j]; if (q.canli && q.son !== tik && q.id === c.unitIds[m]) { r = q; break; } }     // küme bölündü: rozetini korur
      if (!r) { if (!bos) continue; r = bos; r.canli = true; r.t = 0; r.gor = 0; r.pop = 1; r.n = c.count; r.x = c.cx; r.y = c.cy; r.yuru = 0; r.yon = 0; r.ox = 0; }
      if (r.son === tik) continue;
      r.id = c.unitIds[0]; r.son = tik; r.c = c;
      const d = Math.hypot(c.cx - r.x, c.cy - r.y), hz = d * z > 160 ? 1e3 : 16; r.x = yaklas(r.x, c.cx, dt, hz); r.y = yaklas(r.y, c.cy, dt, hz);
      if (c.count !== r.n) { r.n = c.count; r.pop = 0; }
      r.col = c.isWild ? 0 : this.scene._ownerColorInt(c.ownerId); r.kurt = c.isWild; r.alfa = c.hasAlpha; r.sec = c.anySelected; r.sav = c.inCombat;
      const p = !c.isWild ? store.players?.[c.ownerId] : null; r.pakt = p?.allianceId && p.allianceColor ? renk(p.allianceColor) : 0;
      const yl = Math.hypot(c.sumFx, c.sumFy), yr = c.moving && yl > 0.15; r.yuru = kis(r.yuru + (yr ? dt : -dt) * 6); if (yr) r.yon = Math.atan2(c.sumFy, c.sumFx);
    }
    // İç içe duran iki ordunun rozetleri yanlara açılır
    const ac = R ? R.ac : 0, en = 50 / z; let k = 0;
    for (let i = 0; i < ROZET; i++) {
      const a = this.rz[i]; if (!a.canli || a.son !== tik) continue; let it = 0;
      for (let j = 0; j < ROZET; j++) { const b = this.rz[j]; if (j === i || !b.canli || b.son !== tik) continue; const dx = a.x - b.x, dy = a.y - b.y; if (Math.abs(dx) >= en || Math.abs(dy) >= en) continue; it += (en - Math.abs(dx)) * 0.5 * (dx > 0 || (dx === 0 && a.id > b.id) ? 1 : -1) * (1 - Math.abs(dy) / en * 0.6); }
      a.ox = yaklas(a.ox, kis(it, -en, en), dt, 9); a.c.ox = a.ox;
    }
    // Küçükler önce, büyük ordular üstte; kendi ordumuz en üstte
    for (let gec = 0; gec < 2; gec++) for (let j = 0; j < ROZET; j++) {
      const r = this.rz[j]; if (!r.canli) continue;
      const benim = r.col === this.krallik && !r.kurt; if (benim !== !!gec) continue;
      r.t += dt; r.pop = Math.min(1, r.pop + dt / 0.26); r.gor = kis(r.gor + (r.son === tik && ac > 0 ? dt / 0.14 : -dt / 0.12));
      if (r.gor <= 0) { r.canli = false; continue; }
      this._rozetCiz(r, ac * r.gor, R ? R.kalk : 0); k++;
    }
    return k;
  }

  _rozetCiz(r, a, kalk) {
    const h = this.hava, K = this.sayfa.k, z = this.zoom, px = 1 / z, ge = this.geri, nb = 0.5 + 0.5 * Math.sin(this.zaman * (r.sav ? 8 : 4.2) + r.id), giris = 0.7 + 0.3 * a, k = r.kurt ? K.rozet_kurt : K.rozet;
    if (k.bos) return;
    const en = (IS_MOBILE ? 37 : 41) * (r.kurt ? 0.98 : r.n >= 10 ? 1.10 : 1) * (1 - 0.30 * ge), b = en * px / k.w * giris * (r.sec ? 1.10 : 1), x = r.x + r.ox, y = r.y - (kalk + ge * 26) * px, al = a * (1 - 0.45 * ge), Y = MX * b;
    r.sy = y;
    if (r.sec) { h.renk(ALTIN, al * (0.34 + 0.18 * nb)).tur(KAB.LEKE, 2, 0, 0).elips(x, y, 1.05 * b, 0, 1.05 * b * MX / MY); }
    if (r.sav) { h.renk(KORLU, al * (0.36 + 0.22 * nb)).tur(KAB.LEKE, 2, 0, 0).elips(x, y - 0.05 * Y, 1.10 * b, 0, 1.10 * b * MX / MY); }
    if (r.sec) { h.renk(0, al * 0.5).tur(KAB.GOLGE, 0.2).dik(K.rozet_def, x + 0.05 * Y, y + 0.09 * Y, b); h.renk(BEYAZ, al).tur(KAB.ESYA).dik(K.rozet_def, x, y + 0.04 * Y, b * (1.0 + 0.02 * nb)); }
    if (r.yuru > 0) { const c = Math.cos(r.yon), s = Math.sin(r.yon), u = (r.sec ? 0.98 : 0.80) * Y + 2.5 * px * Math.sin(this.zaman * 6), q = b * 0.92; h.renk(0, al * 0.5 * r.yuru).tur(KAB.GOLGE); this._cevrik(h, K.rozet_ok, x + c * u + 2 * px, y + s * u + 2.5 * px, q, c, s); h.renk(BEYAZ, al * r.yuru).tur(KAB.ESYA); this._cevrik(h, K.rozet_ok, x + c * u, y + s * u, q, c, s); }
    if (r.pakt) { h.renk(0, al * 0.5).tur(KAB.GOLGE).dik(K.rozet_ser, x + 0.05 * Y, y + 0.47 * Y, b * 0.86); h.renk(r.pakt, al).tur(KAB.TAKIM).dik(K.rozet_ser, x, y + 0.42 * Y, b * 0.86); }
    h.renk(0, al * 0.70).tur(KAB.GOLGE, 0.5).dik(k, x + 0.07 * Y, y + 0.10 * Y, b * 1.03);
    if (r.kurt) h.renk(r.alfa ? 0xffc9a0 : BEYAZ, al).tur(KAB.ESYA, r.sav ? 1.1 + 0.6 * nb : 0.5).dik(k, x, y, b); else { h.renk(r.col, al).tur(KAB.TAKIM).dik(k, x, y, b); if (acikRenk(r.col)) h.renk(r.col, al).tur(KAB.ISIK, 0.5).dik(k, x, y, b); }      // sarı ve beyaz krallıkta kalkanın yüzü aydınlanır
    this._sayi(h, r.n, x, y + (r.kurt ? 0.62 : 0.115) * Y, b * (r.kurt ? 0.62 : r.n > 99 ? 0.66 : 0.82) * (1 + 0.38 * Math.sin(Math.min(1, r.pop) * Math.PI) * (1 - r.pop)), al);
    // Savaşta: kalkanın ucunda saldırı mührünün küçüğü; sayının altında durur
    if (r.sav) { const q = b * (0.50 + 0.04 * nb), Yy = y + 0.93 * Y; h.renk(0, al * 0.65).tur(KAB.GOLGE, 0.3).dik(K.capraz, x + 0.05 * Y, Yy + 0.07 * Y, q * 1.05); h.renk(BEYAZ, al).tur(KIZGIN, 0.6 + 0.9 * nb, 0, 1, 0).dik(K.capraz, x, Yy, q); }
  }

  /** Ekrana dönük parça, çapasında döner. en: enine çarpan */
  _cevrik(g, k, x, y, b, c, s, en = 1) {
    if (k.bos) return;
    const l = -k.ax * b, r = l + k.w * b, t = -k.ay * b * en, d = t + k.h * b * en, U = k.uv; g._eks(c, s, false);
    g._dort(x + c * l - s * t, y + s * l + c * t, x + c * r - s * t, y + s * r + c * t, x + c * r - s * d, y + s * r + c * d, x + c * l - s * d, y + s * l + c * d, U[0], U[1], U[2], U[3]);
  }

  /** Dökme rakamlarla sayı (0–999) */
  _sayi(g, n, x, y, b, a) {
    const k = this.sayfa.k.rakam; if (k.bos) return;
    n = Math.min(999, n | 0); const d2 = n >= 100 ? (n / 100) | 0 : -1, d1 = n >= 10 ? ((n / 10) | 0) % 10 : -1, d0 = n % 10, en = (d) => (d < 0 ? 0 : d === 1 ? 0.34 : 0.44) * MX * b; let X = x - (en(d2) + en(d1) + en(d0)) / 2;
    for (let gec = 0, X0 = X; gec < 2; gec++) {
      if (gec) g.renk(BEYAZ, a).tur(KAB.ESYA); else g.renk(0, a * 0.6).tur(KAB.GOLGE);
      X = gec ? X0 : X0 + 0.03 * MX * b;
      for (let i = 0; i < 3; i++) { const d = i === 0 ? d2 : i === 1 ? d1 : d0; if (d < 0) continue; const w = en(d); g.dik(k, X + w / 2, gec ? y : y + 0.05 * MX * b, b, d); X += w; }
    }
  }

  // ---------------------------------------------------------------- seçim kutusu

  /** Seçim ve yıkım kutusu: köşelerde dövme tunç köşebent, aralarında gergin burma halat */
  _kutu(B) {
    const h = this.hava, k = this.sayfa.k.halat, v = this.v, z = this.zoom, yik = B.kind === 'demolish', en = 17 / z;      // yeni açılan kutu parmağın çevresindeki köşelerden büyür (_bekle)
    let x0 = v.x + Math.min(B.sx, B.ex) / z, x1 = v.x + Math.max(B.sx, B.ex) / z, y0 = v.y + Math.min(B.sy, B.ey) / z, y1 = v.y + Math.max(B.sy, B.ey) / z;
    const px = Math.max(0, en - (x1 - x0) / 2), py = Math.max(0, en - (y1 - y0) / 2); x0 -= px; x1 += px; y0 -= py; y1 += py;
    if (!k.bos) for (let gec = 0; gec < 2; gec++) {
      if (gec) h.renk(yik ? 0xff9a70 : 0xffeccb, 1).tur(KAB.ESYA); else h.renk(0, 0.6).tur(KAB.GOLGE);
      const kay = gec ? 0 : 3.5 / z;
      for (let i = 0; i < 4; i++) {
        const dik = i & 1, uz = dik ? y1 - y0 : x1 - x0, n = kis(Math.ceil(uz * z / 21), 1, 90), t = uz / n, b = t / k.w, X = i === 1 ? x1 : x0, Y = i === 2 ? y1 : y0, bo = Math.min(1, 21 / z / t) * 1.02;
        for (let j = 0; j < n; j++) this._cevrik(h, k, (dik ? X : X + t * j) + kay, (dik ? Y + t * j : Y) + kay, b * 1.03, dik ? 0 : 1, dik ? 1 : 0, bo);
      }
    }
    this._koseler(x0, y0, x1, y1, Math.min((IS_MOBILE ? 26 : 30) / z, (x1 - x0) * 0.44, (y1 - y0) * 0.44), 1, yik ? 0.9 : 0.12);
  }

  /** Dörtgenin köşelerine tunç köşebent. boy: kolun uzunluğu (dünya pikseli) */
  _koseler(x0, y0, x1, y1, boy, a, isi) {
    const h = this.hava, k = this.sayfa.k.kose, z = this.zoom, b = boy / k.w, g = 3 / z; if (k.bos || b <= 0) return;
    for (let i = 0; i < 4; i++) {
      const c = i === 0 ? 1 : i === 2 ? -1 : 0, s = i === 1 ? 1 : i === 3 ? -1 : 0, x = i === 1 || i === 2 ? x1 : x0, y = i > 1 ? y1 : y0;
      h.renk(0, 0.55 * a).tur(KAB.GOLGE); this._cevrik(h, k, x + g, y + g, b, c, s);
      h.renk(BEYAZ, a).tur(KAB.ESYA, isi); this._cevrik(h, k, x, y, b, c, s);
    }
  }
}

export const yapiR = (code) => (code === 99 ? 2.7 : isCamp(code) ? 1.75 : 1.15);
export const hedefR = (u) => (u.heroic ? 1.25 : u.kind === 'knight' || u.kind === 'wolf_alpha' ? 1.0 : 0.80);

/** BlitzScene'e karışan çağrılar */
export const emirMixin = {
  spawnRipple(wx, wy, color = 0xf0c563, r) { this._fxTakim().emir.halka(wx, wy, color, r); },

  /** Düzen emri (main.js → reformUnits): bugünkü yerde saf tutma */
  spawnFormationPreview(wx, wy, fx, fy, { tight = false } = {}) { this._fxTakim().emir.yuru(this._getSelectedUnitSprites(), wx, wy, fx, fy, { tight }); },
};
