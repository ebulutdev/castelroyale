// Komutan yeteneklerinin kuşbakışı görüntüsü (docs/KUSBAKISI_EFEKT.md §4): sökülen toprak levhası, kaya dişi, krater, savrulan topak, alev, şimşek, otu tarayan ses.
// Her sahne üç vuruşludur: hazırlık (yer titrer, topaklar kalkar) → vuruş (tek karede: donma, itme, kamera, ses) → çöküş (levha gömülür, yarık soğur).
// Işık darbeden doğar; büyü çemberi, düz renk elips, toz perdesi yok. Alanlar sunucunun vurduğu alandır ve her yakınlıkta, gece ve karda okunur.
//   • Dört katman, katman başına bir çizim çağrısı (worldfx.js → FxGfx): alt = yer izleri ve gölgeler (birimlerin altında), orta = komutanın hemen arkası,
//     on = komutanın önündeki dikili parçalar (derinliği onların durduğu yerdir: önlerindeki asker üstlerine çizilir), ust = havadaki parça, alev, şimşek.
//     Yetenek kullanan komutanın gövdesinde üst katmanlar incelir: hareketi hep okunur.
//   • Sahneler zamanın işlevidir: her karede kliplerden ve biçimlerden yeniden kurulur, parçacık listesi yoktur. Olaylar sabit havuzda durur, karede nesne üretilmez.
//   • Vuruşta efektin saati de durur (vurusAni): ilk kare vuruş pozudur, sonra gerçek zamana hızla yetişir.
// Çağıran: scene/combat.js (kit). Dokular maç başladıktan sonra arka planda iner; gelene kadar yalnız tehlike sınırı düz çizgiyle görünür.
// Etkilenen askerlerin üstündeki işaretler (kalkan, nara, boru, şifa) koruma.js'tedir.
import { store, IS_MOBILE } from '../store.js';
import { SlotPool, FxGfx, FxDoku, FX, YZ } from '../worldfx.js';
import { tepki, kameraVur, vurusTut, hisTik, hisSil } from '../battlefeel.js';
import { TH2 } from '../iso.js';
import { LX, LY } from '../fp/coords.js';
import { COLORS, DOOM_STEP } from '../fp/ability_contract.js';
import { WORLD_SCALE } from './base.js';
import { Kiyi, YOL_N } from './kiyi.js';
import { suAl } from '../su.js';

const MX = LX * WORLD_SCALE, MY = LY * WORLD_SCALE;      // yerde 1 m = MX yatay, MY dikey piksel; havada 1 m yukarı = MY
const TAU = Math.PI * 2, PI = Math.PI;
const BEYAZ = 0xffffff, SICAK = 0xffa04c, SIMSEK = 0xa9ccff, KIZGIN = 0xff7a30, KOYU = 0x0b0704, OTISIK = 0x9c9150;       // KIZGIN: tehlike korunun yere düşen ışığı
const calm = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
const SHOUT = { warcry: 'Aslan Narası!', shieldwall: 'Kalkan Duvarı!', quake: 'Yer Sarsan Darbe!', rally: 'Hücum!', breach: 'Yarma!', spear: 'Gök Mızrağı!', banner: 'Sancak Dikildi!', doom: 'Kıyamet Darbesi!' };

// ---- Ayar: vuruşun ağırlığı (süreler sn, itme ekran pikseli) ----
const DONMA = { quake: 0.060, spear: 0.055, doom: 0.075, breach: 0.045 };      // vuruş karesinin durduğu süre
const ITME = { quake: 6, spear: 5, doom: 9, breach: 3.5, banner: 2.6, shieldwall: 2.4 };
const UCUS = 0.095;                                       // mızrağın elden yere uçuşu
const KOS = 0.5;                                          // yarmanın süresi (sunucu: rangeM / speedM)
const KALK = 0.095;                                       // levhanın yerden sökülüşü
const NEFES = [2.4, 2.2, 1.6, 2.0, 1.1];                  // nara, boru, sancak, fetih, kalkan dalgasının ömrü
// Her yeteneğin dalgası ayrı okunur. n: ardışık dalga, ara: aralığı (sn), hiz: yarıçapa varışı (sn), en: kalınlık (m), yirt: cephenin yırtığı (0 düzgün halka, 1 parça parça), don: rengi. Yatan ot zeminden biraz açıktır, saman gibi parlamaz: dalgayı gölgesi ve cepheyle koşan toz okutur (_nefesCiz)
const DALGA = [
  { n: 3, ara: 0.15, hiz: 0.54, en: 1.10, yirt: 0.42, don: 0x7c7440 },     // nara: art arda, yırtık soluklar
  { n: 3, ara: 0.20, hiz: 0.66, en: 1.35, yirt: 0, don: 0x9c9152 },        // boru: hedefe açılan kalın ses yayları
  { n: 2, ara: 0.34, hiz: 0.92, en: 0.95, yirt: 0, don: 0x7f7642 },        // sancak: ağır, düzgün halka; krallık rengine hafifçe çalar
  { n: 2, ara: 0.19, hiz: 0.62, en: 1.20, yirt: 0.10, don: 0x9c8848 },     // fetih
  { n: 1, ara: 0, hiz: 0.30, en: 1.15, yirt: 0.50, don: 0x6f6a3c }];       // kalkan: yere inen darbenin kısa, topraklı sarsıntısı; ezilen otun kendi rengi
const TOPRAKLI = 0x97794c, KORLU = 0xffc486;              // yer sarsanın ve kıyametin dalgası: savrulan toprak, korun aydınlattığı ot

// Kayada kesme (_kes): gözün boyu (px), kesilen dörtgenin doku yerleri, iki satır köşe payı, dörtgenin köşe sırası (FxGfx._yaz)
const GOZ = 48, KES = new Float64Array(12), KES0 = new Float64Array(32), KES1 = new Float64Array(32), KOSE = [0, 1, 2, 0, 2, 3];
const YER = new Float64Array(4);                         // yarma yolunda bir nokta: x, y (dünya pikseli), yön (metre uzayında birim)

const abCfg = (id) => store.config?.heroAbilities?.commander?.[id];
// Saplı mızrağın sapının ekrandaki yönü, kare kare (art/fx/kus_yer.py → SAP)
const SAP_X = Object.freeze([-0.36, -0.60, -0.70, -0.52, -0.20]), SAP_Y = Object.freeze([0.87, 0.65, 0.73, 1.14, 1.33]);
const rnd = (seed, i) => { const v = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453; return v - Math.floor(v); };
// Sıcak döngülerin rastgelesi: çağrı yok, dizi okuması (dönen ondalık sayı yığında kutulanmaz). RN[kok(tohum) + i & 1023]
const RN = new Float64Array(1024);
for (let i = 0; i < 1024; i++) RN[i] = rnd(3.17, i);
const kok = (sd) => (sd * 613.7 & 1023);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (p) => 1 - (1 - p) * (1 - p);
const yumusak = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** 0 → 1, hedefi biraz aşıp oturur: ağır parça yerinden fırlar */
const tasma = (p) => { if (p >= 1) return 1; const q = p - 1; return 1 + 2.9 * q * q * q + 1.9 * q * q; };
/** Vuruşun saati: g gerçek süre, don donma. İlk karede de darbe pozu görünür; donma bitince gerçek zamana hızla yetişir */
const POZ = 0.042;
const vurusAni = (g, don) => (g < don ? POZ + 0.08 * g : g + (POZ - 0.92 * don) * clamp01(1 - (g - don) / 0.11));
const renkler = new Map();
const sayi = (c) => { let v = renkler.get(c); if (v === undefined) renkler.set(c, (v = parseInt(c.slice(1), 16) || BEYAZ)); return v; };

/** Koyu takım renkleri yerde kaybolmasın: rengin ışığı */
const aciklar = new Map();
/** İki rengin ortası (k: ikincinin payı) */
const karis = (a, b, k) => Math.round((a >> 16 & 255) + ((b >> 16 & 255) - (a >> 16 & 255)) * k) << 16 | Math.round((a >> 8 & 255) + ((b >> 8 & 255) - (a >> 8 & 255)) * k) << 8 | Math.round((a & 255) + ((b & 255) - (a & 255)) * k);
const acik = (c) => { let v = aciklar.get(c); if (v === undefined) { const k = (h) => Math.round((c >> h & 255) * 0.72 + 255 * 0.28); aciklar.set(c, (v = k(16) << 16 | k(8) << 8 | k(0))); } return v; };

export function hostileTo(ownerId) {
  if (ownerId === store.myPlayerId) return false;
  const t = store.players?.[store.myPlayerId]?.teamId;
  return !t || store.players?.[ownerId]?.teamId !== t;
}
const ayniTaraf = (a, b) => { if (a === b) return true; const t = store.players?.[a]?.teamId; return !!t && store.players?.[b]?.teamId === t; };

/** Hattın metre uzayındaki yönü (olaydaki fx, fy mantıksal birim vektördür) */
const dir = { x: 0, y: 0 };
function metreDir(fx, fy) {
  const x = (fx || 0) / LX, y = (fy || 0) / LY, l = Math.sqrt(x * x + y * y);
  dir.x = l ? x / l : 0; dir.y = l ? y / l : 1;
  return dir;
}

/** Çevre boyunca i. açı: arkadan (ekranda yukarıdan) öne doğru, sağ-sol sırayla. Öndeki arkadakinin üstüne çizilir */
const sirali = (i, n) => -PI / 2 + (i & 1 ? 1 : -1) * ((i + 1) >> 1) / n * TAU;
/** Yönlü parçanın karesi (kus_yer: 0 yukarı … 2 sağ … 4 aşağı; sol yan aynadır) */
const yonKare = (b) => { const C = Math.cos(b); return Math.round((Math.atan2(Math.sin(b), Math.abs(C)) / PI * 180 + 90) / 45); };

export class YetenekFx {
  constructor(scene) {
    this.scene = scene;
    this.doku = new FxDoku(scene, MX, IS_MOBILE);
    this.alt = new FxGfx(scene, 80.5, this.doku);         // birim gölgesinin (82) ve yapıların altında
    this.ust = new FxGfx(scene, 4890, this.doku);         // birimlerin ve gece perdesinin (4882) üstünde, oyun içi arayüzün (4990) altında
    this.orta = new FxGfx(scene, 1000, this.doku);        // derinliği her karede komutanın hemen altına iner (_komutanlar)
    this.on = new FxGfx(scene, 1001, this.doku);          // komutanın önünde duran parçalar
    this.kahramanlar = new SlotPool(4, () => ({ id: 0, x: 0, y: 0, t: 0, dur: 0 }));      // yetenek kullanan komutanlar
    this.casts = new SlotPool(12, () => ({ unitId: 0, ab: '', foe: false, x: 0, y: 0, mx: 0, my: 0, r: 0, l: 0, w: 0, seed: 0, t: 0, dur: 0, out: 0 }));   // hazırlık; out > 0: sönüyor
    this.darbeler = new SlotPool(8, () => ({ x: 0, y: 0, r0: 0, r1: 0, r2: 0, n: 0, wave: 0, seed: 0, g: 0, t: 0, dur: 0, k: 1, don: 0 }));    // yer darbesi: n dalga; g gerçek süre, t vuruş saati; k: üstüne yenisi binen iz soluklaşır
    this.hatlar = new SlotPool(8, () => ({ spear: false, x: 0, y: 0, tx: 0, ty: 0, r: 0, w: 0, renk: 0, id: 0, vurdu: false, seed: 0, g: 0, t: 0, dur: 0, sur: 0, kiy: false, yol: new Float64Array(2 * YOL_N + 2) }));        // mızrak ya da yarma; kiy: yarma suda, kayada ya da duvarda kesildi; yol: yarmanın gerçek yolu (kiyi.js → yarmaYolu); sur: yarmanın sonuna varışı (sn)
    this.nefesler = new SlotPool(12, () => ({ tur: 0, x: 0, y: 0, r: 0, yon: 0, yay: 1, renk: 0, seed: 0, t: 0, dur: 0 }));                      // otu tarayan ses: 0 nara, 1 boru, 2 sancak, 3 fetih, 4 kalkan
    this.isaretler = new SlotPool(6, () => ({ x: 0, y: 0, renk: 0, seed: 0, t: 0, dur: 0 }));                                   // borunun hedefi
    this.carpmalar = new SlotPool(12, () => ({ x: 0, y: 0, dx: 0, dy: 0, buyuk: false, seed: 0, t: 0 }));                       // ağır vuruşun kıvılcımı
    this.sancaklar = new SlotPool(8, () => ({ id: '', x: 0, y: 0, r: 0, dur: 0, renk: 0, foe: false, t: 0, son: -1, kalan: 1, gordu: false }));      // dikili sancaklar; son ≥ 0: kapanıyor
    this.ayaklar = new SlotPool(IS_MOBILE ? 10 : 20, () => ({ x: 0, y: 0, yon: 1, seed: 0, t: 0 }));                            // sıradan dövüşte ayağın kaldırdığı toz
    this.kiyi = new Kiyi();                               // suyun yeri
    this.view = null; this.bol = 1; this.yakin = 1; this.kucuk = true; this.ot = BEYAZ; this.sirt = OTISIK; this.gece = 0; this.kar = 0; this.now = 0; this.cizgi = 1;
    this.L = [null, null, null]; this.T = [null, null, null, null, null]; this.D = [null, null]; this.TAS = null;      // levha, topak, kaya dişi (dokular gelince)
  }

  birak() { hisSil(); this.doku.birak(); }                // katmanları sahne kendisi yok eder

  silKare() { this.alt.clear(); this.orta.clear(); this.on.clear(); this.ust.clear(); }

  temizle() {
    for (const p of [this.casts, this.darbeler, this.hatlar, this.nefesler, this.isaretler, this.kahramanlar, this.carpmalar, this.sancaklar, this.ayaklar]) p.clear();
    hisSil(); this.silKare();
  }

  _gorunur(x, y, pay = 240) { const v = this.view; return x >= v.x - pay && x <= v.right + pay && y >= v.y - pay && y <= v.bottom + pay; }

  // ================================================================ olaylar

  /** Yetenek olayları. Bizden değilse false döner */
  olay(ev) {
    const scene = this.scene, ab = ev.type;
    this.view = scene.cameras.main.worldView;
    if (ab === 'castEnd') {
      this._castBitir(ev.unitId, ev.ab);
      const u = scene.unitSprites.get(ev.unitId);
      if (u && ev.why === 'stun' && this._gorunur(u.curX, u.curY)) this._bagir(ev.unitId, u.curX, u.curY, 'Kesildi!', '#cbd5e1');
      return true;
    }
    if (ab !== 'cast' && !SHOUT[ab]) return false;
    const x = ev.x * WORLD_SCALE, y = ev.y * WORLD_SCALE, foe = hostileTo(ev.ownerId);
    if (ab === 'cast') { this._castBasla(ev, x, y, foe); return true; }
    this._castBitir(ev.unitId, ab);
    const seed = this._tohum(ev.unitId), renk = sayi(store.players?.[ev.ownerId]?.color || '#fcd34d');
    if (ab === 'banner') this._sancakDik(ev, x, y, renk, foe);
    if (!this._gorunur(x, y) && !(ab === 'spear' && this._gorunur(ev.tx * WORLD_SCALE, ev.ty * WORLD_SCALE))) return true;
    this._komutan(ev.unitId, x, y, ab === 'doom' ? 3.2 : 2.2);
    if (ab !== 'doom') this._bagir(ev.unitId, x, y, SHOUT[ab], foe ? '#ffb4a2' : '#fde68a');      // ultinin adı hazırlıkta çıktı
    const kom = scene.unitSprites.get(ev.unitId);
    switch (ab) {
      case 'warcry':
        this._nefes(0, x, y, ev.r * WORLD_SCALE / MX);
        this._takim(ev.ownerId, x, y, ev.r * WORLD_SCALE, 0.42, 0, 9);
        kameraVur(scene, 2.2, 0, -1, 0.3);
        scene._playSfxThrottled('warcry', 600);
        break;
      case 'shieldwall':
        this._nefes(4, x, y, ev.r * WORLD_SCALE / MX);
        kameraVur(scene, ITME.shieldwall, 0, 1, 0.2);
        scene._playSfxThrottled('slam', 400);
        break;
      case 'quake': {
        const r = ev.r / LX, c = abCfg('quake');
        this._darbe(x, y, 1, r, 0, 0, 4.4, seed, DONMA.quake);
        this._savur(ev.ownerId, x, y, r, (c?.radiusIn || 31) / LX, DONMA.quake * 1000);
        vurusTut(scene, kom, DONMA.quake * 1000 + 40);
        kameraVur(scene, ITME.quake, 0, 1, 0.34);
        scene._playSfxThrottled('quake', 400);
        break;
      }
      case 'rally': {
        const hedef = Number.isFinite(ev.tx), tx = ev.tx * WORLD_SCALE, ty = ev.ty * WORLD_SCALE, yon = hedef ? Math.atan2((ty - y) / MY, (tx - x) / MX) : 0;
        this._nefes(1, x, y, ev.r * WORLD_SCALE / MX, yon, hedef ? 0.40 : 1);
        this._takim(ev.ownerId, x, y, ev.r * WORLD_SCALE, 0.4, hedef ? Math.cos(yon) * 0.17 : 0, 5);
        if (hedef) { const s = this.isaretler.take(); s.x = tx; s.y = ty; s.renk = renk; s.seed = seed; s.t = -0.12; s.dur = 2.6; }
        kameraVur(scene, 1.8, Math.cos(yon), Math.sin(yon), 0.26);
        scene._playSfxThrottled('horn', 400);
        break;
      }
      case 'breach': {
        const c = abCfg('breach'), d = metreDir(ev.fx, ev.fy), l = c?.rangeM || 13, w = (c?.width || 22) * WORLD_SCALE / MX;
        const h = this._hat(false, x, y, x, y, 0, w, 3.9, renk, ev.unitId), Y = this.kiyi.yarmaYolu(h.yol, x, y, d.x, d.y, l, c?.speedM || l / KOS, ev.ownerId);      // yarık komutanın durduğu yerde biter
        h.tx = h.yol[2 * YOL_N]; h.ty = h.yol[2 * YOL_N + 1]; h.sur = Math.max(0.05, KOS * Y.oran); h.kiy = Y.engel;
        const k = ((h.tx - x) / MX) * d.x + ((h.ty - y) / MY) * d.y;
        this._biclet(ev.ownerId, x, y, d.x, d.y, k + 1, w, KOS / l, 0.62, DONMA.breach * 1000);
        kameraVur(scene, ITME.breach, d.x, d.y, 0.4);
        scene._playSfxThrottled('breach', 350);
        break;
      }
      case 'spear': {
        const tx = ev.tx * WORLD_SCALE, ty = ev.ty * WORLD_SCALE, mx = (tx - x) / MX, my = (ty - y) / MY, l = Math.sqrt(mx * mx + my * my) || 1;
        this._hat(true, x, y, tx, ty, ev.rm || 2.6, 0, 3.8, renk, ev.unitId);       // ses, kamera, donma saplandığı karede: _saplandi
        this._biclet(ev.ownerId, x, y, mx / l, my / l, l, abCfg('spear')?.widthM || 0.9, UCUS / l, 0.3, 45);
        break;
      }
      case 'banner':
        this._nefes(2, x, y, ev.rm || 5, 0, 1, renk);
        kameraVur(scene, ITME.banner, 0, 1, 0.24);
        scene._playSfxThrottled('banner', 400);
        break;
      case 'doom':
        this._darbe(x, y, 3, ev.rm?.[0] || 3.5, ev.rm?.[1] || 7, ev.rm?.[2] || 10, 8.5, seed, DONMA.doom);
        this._savur(ev.ownerId, x, y, ev.rm?.[2] || 10, ev.rm?.[0] || 3.5, DONMA.doom * 1000);
        vurusTut(scene, kom, DONMA.doom * 1000 + 60);
        scene._playSfxThrottled('doom', 400);
        break;
    }
    return true;
  }

  /** Hazırlık ile vuruşun yarığı aynı yöne baksın */
  _tohum(unitId) { return ((+unitId || 1) * 7.31) % 97; }

  _castBasla(ev, x, y, foe) {
    const c = abCfg(ev.ab), s = this.casts.take(), d = metreDir(ev.fx, ev.fy), scene = this.scene;
    s.live = false;                                        // kendi yuvasını söndürmesin
    this._castBitir(ev.unitId, ev.ab);
    s.live = true;
    s.unitId = ev.unitId; s.ab = ev.ab; s.foe = foe; s.x = x; s.y = y; s.mx = d.x; s.my = d.y; s.seed = this._tohum(ev.unitId);
    s.r = ev.rm || 0; s.l = ev.lm || 0; s.w = c?.widthM || 0.9; s.t = 0; s.dur = Math.max(0.05, (ev.ms || 0) / 1000); s.out = 0;
    this._komutan(ev.unitId, x, y, s.dur + 0.5);
    if (ev.ab !== 'doom') return;
    if (foe) store.onFoeUlt?.(ev);
    if (this._gorunur(x, y)) {
      this._bagir(ev.unitId, x, y, SHOUT.doom, foe ? '#ff8a72' : '#fde68a');
      scene._playSfxThrottled('doomCharge', 900);
    }
  }

  /** Bağırış can çubuğunun üstünde durur, yüzü kapatmaz */
  _bagir(unitId, x, y, yazi, renk) { this.scene._spawnFloatText(x, y - (this.scene.unitSprites.get(unitId)?.h || 100) - 42, yazi, renk); }

  /** Yetenek kullanan komutan: dur saniye boyunca efektin önünde okunur */
  _komutan(unitId, x, y, dur) {
    const p = this.kahramanlar;
    let s = null;
    for (let i = 0; i < p.cap; i++) if (p.items[i].live && p.items[i].id === unitId) s = p.items[i];
    s = s || p.take();
    s.id = unitId; s.x = x; s.y = y; s.t = 0; s.dur = dur;
  }

  /** Komutanların açıklığı ve ara katmanların derinliği */
  _komutanlar(dt) {
    const p = this.kahramanlar, D = this.darbeler, H = this.hatlar;
    let y = Infinity, z = -Infinity;
    this.ust.kahSil(); this.alt.kahSil(); this.on.kahSil();
    if (p.count) for (let i = 0; i < p.cap; i++) {
      const s = p.items[i];
      if (!s.live) continue;
      s.t += dt;
      if (s.t >= s.dur) { p.drop(s); continue; }
      const u = this.scene.unitSprites.get(s.id), h = u?.h || 100;
      if (u) { s.x = u.curX; s.y = u.curY; }
      const a = 0.9 * clamp01((s.dur - s.t) / 0.5);
      this.ust.kahAc(i, s.x, s.y - h * 0.46, h * 0.56, a); this.on.kahAc(i, s.x, s.y - h * 0.46, h * 0.56, a);
      if (s.y < y) y = s.y;
    }
    if (D.count) for (let i = 0; i < D.cap; i++) { const s = D.items[i]; if (s.live) { if (s.y < y) y = s.y; z = Math.max(z, s.y + 1.75 * MY); } }
    if (H.count) for (let i = 0; i < H.cap; i++) { const s = H.items[i]; if (s.live && s.spear) z = Math.max(z, s.ty + 0.5 * MY); }
    const d = 1000 + (y - 3) / TH2 * 10 + 3, e = 1000 + z / TH2 * 10 + 3;               // birimlerin derinlik ölçüsü (scene.js)
    if (y < Infinity && Math.abs(d - this.orta.depth) > 0.01) this.orta.setDepth(d);
    if (z > -Infinity && Math.abs(e - this.on.depth) > 0.01) this.on.setDepth(e);
  }

  /** Vuruş geldi ya da kesildi: birimin sınırı söner */
  _castBitir(unitId, ab) {
    const p = this.casts;
    if (p.count) for (let i = 0; i < p.cap; i++) { const s = p.items[i]; if (s.live && !s.out && s.unitId === unitId && s.ab === ab) s.out = 0.001; }
  }

  _darbe(x, y, n, r0, r1, r2, dur, seed, don) {
    const s = this.darbeler.take();
    s.x = x; s.y = y; s.n = n; s.r0 = r0; s.r1 = r1; s.r2 = r2; s.wave = 0; s.seed = seed; s.g = 0; s.t = POZ; s.dur = dur; s.k = 1; s.don = calm?.matches ? 0 : don;
  }

  _hat(spear, x, y, tx, ty, r, w, dur, renk, id) {
    const s = this.hatlar.take();
    s.spear = spear; s.x = x; s.y = y; s.tx = tx; s.ty = ty; s.r = r; s.w = w; s.renk = renk; s.id = id; s.vurdu = false; s.seed = (x * 0.17 + ty * 0.31) % 89; s.g = 0; s.t = 0; s.dur = dur; s.sur = KOS; s.kiy = false;
    return s;
  }

  /** tur: 0 nara, 1 boru, 2 sancak, 3 fetih, 4 kalkan; r metre; yon ve yay: borunun baktığı yön ve açıklığı (yarı açı / π) */
  _nefes(tur, x, y, r, yon = 0, yay = 1, renk = 0) {
    const s = this.nefesler.take();
    s.tur = tur; s.x = x; s.y = y; s.r = r; s.yon = yon; s.yay = yay; s.renk = renk; s.seed = (x * 0.13 + y * 0.29) % 83; s.t = 0; s.dur = NEFES[tur];
  }

  fetih(x, y) { this._nefes(3, x, y, 6.2); }

  /** Ağır vuruş (battlefeel.js → heavyHit): (dx, dy) vuruşun yönü */
  carpma(x, y, dx, dy, buyuk) {
    const s = this.carpmalar.take();
    s.x = x; s.y = y; s.dx = dx; s.dy = dy; s.buyuk = buyuk; s.seed = (x * 0.37 + y * 0.19) % 71; s.t = 0;
  }

  // ---- Çarpılan ve sesi duyan askerlerin tepkisi (battlefeel.js) ----

  /** Dalga dostları geçerken sıçratır ya da yönüne yatırır */
  _takim(ownerId, x, y, r, sure, egim, zip) {
    let n = 0;
    for (const u of this.scene.unitSprites.values()) {
      if (n >= 40 || !u.spr.visible || u.ownerId === 'wild' || !ayniTaraf(u.ownerId, ownerId)) continue;
      const dx = u.curX - x, dy = (u.curY - y) * (MX / MY), d = Math.sqrt(dx * dx + dy * dy);
      if (d > r * 1.05 || d < 12) continue;                // komutanın kendisi klibini oynar
      tepki(u, d / r * 0.36, sure, egim || dx / d * 0.09, 0, 0, zip * (1 - 0.4 * d / r)); n++;
    }
  }

  /** Merkezden dışa savrulan düşmanlar: yakındakiler ağır yer */
  _savur(ownerId, x, y, R, Ric, don) {
    let n = 0;
    for (const u of this.scene.unitSprites.values()) {
      if (n >= 40 || !u.spr.visible || ayniTaraf(u.ownerId, ownerId)) continue;
      const dx = (u.curX - x) / MX, dy = (u.curY - y) / MY, d = Math.sqrt(dx * dx + dy * dy) || 0.01;
      if (d > R + 0.4) continue;
      const agir = d < Ric ? 1 : 0.65, gec = R > 6 ? (d < Ric ? 0 : d < R * 0.7 ? DOOM_STEP : DOOM_STEP * 2) : 0;
      tepki(u, gec, 0.66, (Math.abs(dx) / d > 0.12 ? Math.sign(dx) : n & 1 ? 1 : -1) * 0.42 * agir, dx / d * 15 * agir, dy / d * 10 * agir, 24 * agir, gec ? don * 0.7 : don, 52); n++;
    }
  }

  /** Bir hat boyunca sırayla çarpılanlar. hiz: metre başına sn; yan: yana savrulma payı */
  _biclet(ownerId, x, y, ux, uy, l, w, hiz, yan, don) {
    let n = 0;
    for (const u of this.scene.unitSprites.values()) {
      if (n >= 30 || !u.spr.visible || ayniTaraf(u.ownerId, ownerId)) continue;
      const mx = (u.curX - x) / MX, my = (u.curY - y) / MY, d = mx * ux + my * uy, e = mx * -uy + my * ux;
      if (d < -0.6 || d > l || Math.abs(e) > w + 0.3) continue;
      const s = e >= 0 ? 1 : -1, kx = -uy * s * yan + ux * (1 - yan), ky = ux * s * yan + uy * (1 - yan);
      tepki(u, Math.max(0.001, d * hiz), 0.6, (Math.abs(kx) > 0.1 ? Math.sign(kx) : s) * 0.40, kx * 16, ky * 11, 18, don, 50); n++;
    }
  }

  // ================================================================ kare

  ciz(dt) {
    const scene = this.scene, cam = scene.cameras.main, v = this.view = cam.worldView, D = this.doku;
    this.now = scene.time.now * 0.001;
    hisTik(scene, dt);
    this.goz = Math.max(GOZ, 30 / cam.zoom);                        // kayada kesme gözü ekranda hep aynı irilikte: uzakta köşe sayısı artmaz
    this.kucuk = cam.zoom >= (IS_MOBILE ? 0.2 : 0.14);
    this.yakin = Math.min(2.4, Math.max(1, 0.42 / cam.zoom));                                                                // uzakta alev, sancak ve taş ekranda en az okunur boyda kalır
    this.cizgi = Math.max(1, 0.5 / cam.zoom);                                                                                // sınır şeridinin kalınlık çarpanı
    this.ust.izGuc = 1 + 0.5 * clamp01((0.62 - cam.zoom) / 0.32);
    this._isikAl(cam); this._suAl();
    this._yogunluk();
    this._komutanlar(dt);
    const x0 = v.x - 90, x1 = v.right + 90, y0 = v.y - 90, y1 = v.bottom + 90, tum = D.hazir;
    if (tum && this.L[0] !== D.klip.levha0) { const K = D.klip, { L, T, D: S } = this; L[0] = K.levha0; L[1] = K.levha1; L[2] = K.levha2; this.TAS = K.topak1; T[0] = K.topak0; T[1] = K.topak2; T[2] = K.topak0; T[3] = K.topak1; T[4] = K.topak2; S[0] = K.dis0; S[1] = K.dis1; }

    if (this.darbeler.count) {
      this._izleriDuzenle(dt);
      for (let i = 0; i < this.darbeler.cap; i++) {
        const s = this.darbeler.items[i];
        if (!s.live) continue;
        s.g += dt; s.t = vurusAni(s.g, s.don);
        if (s.t >= s.dur) { this.darbeler.drop(s); continue; }
        if (tum && !this._disi(s, this._yari(s, s.n - 1) * 1.3)) { if (s.n > 1) this._kiyametCiz(s); else this._sarsCiz(s); }
      }
    }
    if (this.nefesler.count) for (let i = 0; i < this.nefesler.cap; i++) {
      const s = this.nefesler.items[i];
      if (!s.live) continue;
      s.t += dt;
      if (s.t >= s.dur) this.nefesler.drop(s); else if (tum && !this._disi(s, s.r)) this._nefesCiz(s);
    }
    if (store.mode === 'playing') this._sancaklar(dt, x0, x1, y0, y1, tum);
    if (this.casts.count) for (let i = 0; i < this.casts.cap; i++) {
      const s = this.casts.items[i];
      if (!s.live) continue;
      s.t += dt;
      if (s.out || s.t > s.dur + 0.25) s.out += dt;                                 // vuruş olayı gecikirse sınır kısa süre dolu bekler
      if (s.out >= 0.16) { this.casts.drop(s); continue; }
      if (!s.l) {                                                                   // ulti frenlerken komutan biraz kayar: sınır onunla gelir
        const u = scene.unitSprites.get(s.unitId), q = Math.min(1, dt * 9);
        if (u && !s.out) { s.x += (u.targetX - s.x) * q; s.y += (u.targetY - s.y) * q; }
      }
      if (!this._disi(s, s.l + s.r)) { if (tum) this._castCiz(s); else this._yedekSinir(s); }
    }
    if (this.hatlar.count) for (let i = 0; i < this.hatlar.cap; i++) {
      const s = this.hatlar.items[i];
      if (!s.live) continue;
      s.g += dt;
      if (s.spear) { if (!s.vurdu && s.g >= UCUS) this._saplandi(s); s.t = s.vurdu ? vurusAni(s.g - UCUS, calm?.matches ? 0 : DONMA.spear) : s.g - UCUS; } else s.t = s.g;
      if (s.t >= s.dur) this.hatlar.drop(s); else if (tum) { if (s.spear) this._mizrakCiz(s); else this._yarmaCiz(s); }
    }
    if (this.isaretler.count) for (let i = 0; i < this.isaretler.cap; i++) {
      const s = this.isaretler.items[i];
      if (!s.live) continue;
      s.t += dt;
      if (s.t >= s.dur) this.isaretler.drop(s); else if (tum && s.t > 0) this._isaretCiz(s);
    }
    if (this.carpmalar.count) for (let i = 0; i < this.carpmalar.cap; i++) {
      const s = this.carpmalar.items[i];
      if (!s.live) continue;
      s.t += dt;
      if (s.t >= 0.5) this.carpmalar.drop(s); else if (tum) this._carpmaCiz(s);
    }
    if (tum && this.kucuk) this._ayakTozu(dt);
  }

  _disi(s, r) { const v = this.view; return s.x + r * MX < v.x - 90 || s.x - r * MX > v.right + 90 || s.y + r * MY < v.y - 90 || s.y - (r + 4) * MY > v.bottom + 90; }

  /** Katmanların aldığı ışık: gece perdesinin (daynight.js, derinlik 4880) altındakileri o karartır, üstteki kendi çarpanını taşır */
  _isikAl(cam) {
    const dn = this.scene.dayNight, m = dn?.spriteMul, A = this.alt.ortam, O = this.orta.ortam, N = this.on.ortam, U = this.ust.ortam, kar = clamp01(this.scene._winterFactorVisual || 0);
    const n = this.gece = dn?.night || 0, c = dn?.lm?.visible ? dn._overlayColor(dn.nightTileW ?? 1) : BEYAZ, k = 1 + 0.22 * n;               // kalkan toz ay ışığını alır
    for (let i = 0; i < 3; i++) { A[i] = O[i] = N[i] = m ? m[i] : 1; U[i] = A[i] * (c >> (16 - 8 * i) & 255) / 255 * k; }
    this.kar = A[3] = O[3] = N[3] = U[3] = kar;
    this.sirt = kar > 0.4 ? 0xf2f6ff : OTISIK;                                                                                // dalganın yatırdığı otun (karda karın) aydınlık sırtı
    this.ot = store.season === 'summer' ? 0xffe39a : store.season === 'autumn' || store.season === 'fall' ? 0xffd08a : 0xfff6dc;      // ezik otun tonu zemininkine uyar
    // Işık koyu zeminde toplanır, açık zeminde (kar, yaz otu) kendi rengiyle örter
    const ort = 0.6 + 0.32 * kar * (1 - 0.6 * n) - 0.22 * n * (1 - kar), gun = 0.95 - 0.5 * n - (store.weather === 'rain' ? 0.2 : 0), gok = 0.58 + 0.2 * n, z = this.now % 1000;
    this._isikYaz(this.alt, ort, z, gun, gok); this._isikYaz(this.orta, ort, z, gun, gok); this._isikYaz(this.on, ort, z, gun, gok); this._isikYaz(this.ust, ort, z, gun, gok);
  }

  /** Suyun derinlik dokusu (su.js) gelince yerdeki izler kıyı çizgisinde kesilir */
  _suAl() {
    this.kiyi.al(store.mapId);
    const D = this.doku, S = suAl(this.scene.renderer), var_ = S?.hazir ? 1 : 0, buz = store.lakesFrozen ? 1 : 0;
    if (var_) { D.su.webGLTexture = S.der; D.suMap[0] = S.map[0]; D.suMap[1] = S.map[1]; D.suMap[2] = S.map[2]; D.suMap[3] = S.map[3]; }
    this._suYaz(this.alt, var_, buz, 1); this._suYaz(this.orta, var_, buz, 0); this._suYaz(this.on, var_, buz, 0); this._suYaz(this.ust, var_, buz, 0);
  }

  _suYaz(g, v, buz, yer) { g.suB[0] = v; g.suB[1] = buz; g.suB[2] = yer; }

  _isikYaz(g, ort, z, gun, gok) { g.isik[0] = ort; g.isik[1] = z; g.gun[0] = gun; g.gun[1] = gok; }

  /** Parça sayısı: güç kademesi ve aynı anda süren darbe sayısı azaltır */
  _yogunluk() {
    let yeni = 0;
    if (this.darbeler.count) for (let i = 0; i < this.darbeler.cap; i++) { const s = this.darbeler.items[i]; if (s.live && s.t < 2) yeni += s.n > 1 ? 1 : 0.4; }
    const t = this.scene.power?.tier;
    this.bol = (t === 'high' ? 1 : t === 'balanced' ? 0.75 : t ? 0.5 : 1) * (IS_MOBILE ? 0.6 : 1) * (yeni > 2 ? Math.max(0.4, 2 / yeni) : 1);
  }

  _adet(n) { return Math.max(2, Math.round(n * this.bol)); }

  // ================================================================ ortak parçalar

  /** Zamanla oynayan klip: t < 0 başlamadı, t ≥ dur bitti. s: boy çarpanı */
  _kl(g, c, t, dur, x, y, s, a, bicim = FX.TOZ, isi = 0, renk = BEYAZ, ayna = false, sy = 1, asinma = 0) {
    if (t < 0 || t >= dur || a <= 0.004) return;
    const p = t / dur;
    if (bicim === FX.ATES) a *= Math.min(1, (1 - p) * 2.3);
    if (c === this.doku.klip.tas) asinma = 1; else if (bicim === FX.TOZ) asinma += 0.05 + 0.26 * p * p;       // toz dağılırken yer yer yırtılır
    g.renk(renk, a).ayar(bicim, isi, asinma).klip(c, p * (c.n - 1), x, y, s, sy, ayna);
  }

  // Adı B ile biten: sayılar çizim yazmacından (worldfx.js → YZ). Ortak yerler: 0 saydamlık, 1 ısı, 2 aşınma, 4 x, 5 y, 6 boy, 7 dikey, 8 dönüş, 9 süre

  /** Klibin f0..f1 karesi arası: başta açılır, sonda söner. don: eğim (radyan) */
  _ara(g, c, t, dur, f0, f1, x, y, s, a, bicim, isi, ayna, sy, don) {
    if (t < 0 || t >= dur) return;
    YZ[0] = a; YZ[1] = isi; YZ[4] = x; YZ[5] = y; YZ[6] = s; YZ[7] = sy; YZ[8] = don; YZ[9] = t; YZ[10] = dur; YZ[11] = f0; YZ[12] = f1;
    this._araB(g, c, bicim, ayna);
  }

  /** _ara(); YZ[9] t, [10] dur, [11] f0, [12] f1 */
  _araB(g, c, bicim, ayna) {
    const p = YZ[9] / YZ[10];
    if (p < 0 || p >= 1) return;
    let a = YZ[0] * Math.min(1, p * 9) * Math.min(1, (1 - p) * (bicim === FX.ATES ? 2.1 : 3.4));
    if (a <= 0.004) return;
    if (bicim === FX.ATES) { YZ[1] *= 1.16 - 0.68 * p; YZ[2] = 0; }
    else { YZ[2] = bicim === FX.TOZ ? 0.05 + 0.22 * p * p : 0; if (c === this.doku.klip.toz_puf && this.kiyi.suB()) { bicim = FX.SU; a *= 0.7; YZ[7] *= 0.5; YZ[6] *= 1 + 0.6 * p; } }        // suda toz kalkmaz: su serpintisi
    YZ[0] = a; YZ[3] = YZ[11] + (YZ[12] - YZ[11]) * p;
    g.boya(BEYAZ, bicim).klipB(c, ayna, false);
  }

  /** (YZ[4], YZ[5]) açık su mu: çevresi de su. Kıyının dibinde kayalık durur; orada su fışkırmaz */
  _acikSuB() {
    const x = YZ[4], y = YZ[5], K = this.kiyi, a = K.su(x, y) && K.su(x - 2 * MX, y) && K.su(x + 2 * MX, y) && K.su(x, y - 3 * MY) && K.su(x, y + 2 * MY);
    YZ[4] = x; YZ[5] = y;
    return a;
  }

  /** Fışkıran koyu toprak; don: yattığı yön (radyan). Karda karla karışıktır, suda su sıçrar */
  _fiskiye(g, t, x, y, s, don = 0, isi = 0, ayna = false, a = 1, sy = 1) {
    if (t < 0 || t >= 0.74) return;
    YZ[0] = a; YZ[1] = isi; YZ[4] = x; YZ[5] = y; YZ[6] = s; YZ[7] = sy; YZ[8] = don; YZ[9] = t;
    this._fiskiyeB(g, ayna);
  }

  _fiskiyeB(g, ayna) {
    const c = this.doku.klip.toprak, t = YZ[9];
    if (t < 0 || t >= 0.74) return;
    const su = this.kiyi.suB();
    if (su && !this._acikSuB()) return;
    YZ[0] *= Math.min(1, (0.74 - t) / 0.24); YZ[2] = 0.75 * t * t; YZ[3] = 1.2 + t / 0.74 * (c.n - 2.2);
    if (su) YZ[1] = 0;
    g.boya(BEYAZ, su ? FX.SU : FX.TOZ).klipB(c, ayna, false);
  }

  /** Yere düşen yumuşak ışık (r metre) */
  _leke(g, x, y, r, renk, a) { YZ[0] = a; YZ[4] = x; YZ[5] = y; YZ[6] = r; this._lekeB(g, renk); }

  _lekeB(g, renk) { if (YZ[0] <= 0.004) return; YZ[1] = YZ[2] = YZ[3] = YZ[8] = 0; YZ[7] = YZ[6] * MY; YZ[6] *= MX; g.boya(renk, FX.LEKE).elipsB(); }

  /** Yerde koyu yumuşak gölge (r metre) */
  _kara(x, y, r, a, sert = 0.15) { YZ[0] = a; YZ[3] = sert; YZ[4] = x; YZ[5] = y; YZ[6] = r; this._karaB(); }

  _karaB() { if (YZ[0] <= 0.004) return; YZ[1] = YZ[2] = YZ[8] = 0; YZ[7] = YZ[6] * MY; YZ[6] *= MX; this.alt.boya(KOYU, FX.KARA).elipsB(); }

  /** Sökülmüş levha ya da kaya dişi ve gölgesi. b: baktığı yön, kalk 0..: dikliği, coz 0..1: ufalanma */
  _levha(g, c, x, y, b, s, kalk, isi, coz) { YZ[1] = isi; YZ[2] = coz; YZ[4] = x; YZ[5] = y; YZ[6] = s; YZ[7] = kalk; YZ[8] = b; this._levhaB(g, c); }

  /** _levha(); YZ[7] kalk, [8] yön. Suda ve kayada levha sökülmez */
  _levhaB(g, c) {
    const kalk = YZ[7];
    if (kalk < 0.03 || this.kiyi.suB() || this.kiyi.kayaB() > 0.5) return;
    const isi = YZ[1], coz = YZ[2], x = YZ[4], y = YZ[5], s = YZ[6], b = YZ[8], ayna = Math.cos(b) < -1e-3, kare = Math.round((Math.atan2(Math.sin(b), Math.abs(Math.cos(b))) / PI * 180 + 90) / 45);
    YZ[0] = 0.55 * Math.min(1, kalk) * (1 - coz); YZ[3] = 0.15; YZ[5] = y + 2; YZ[6] = 0.66 * s; this._karaB();
    YZ[0] = 0.50 * (1 - 0.6 * this.gece) * (1 - coz); YZ[1] = YZ[2] = YZ[3] = 0; YZ[4] = x; YZ[5] = y; YZ[6] = s; YZ[7] = Math.min(1.1, kalk); this.alt.boya(KOYU, FX.GOLGE).golgeB(c, kare, ayna, false);
    YZ[0] = 1; YZ[1] = isi; YZ[2] = coz * 0.98; YZ[6] = s; YZ[7] = kalk; YZ[8] = 0; g.boya(this.ot, FX.KABART).dikB(c, kare, ayna);
  }

  /**
   * Halka boyunca sökülen levhalar: arkadakiler orta, öndekiler on katmanında. R metre, omur: gömülmeye başladığı an (sn).
   * Kalkış taşarak oturur; gömülürken sırayla iner ve ufalanır. ters: kopan toprak yüzünü dışa (öndekinde bakana) veren payı, son: kenarındaki korun sönme hızı (1/sn)
   */
  _levhalar(X, Y, R, n, t, sd, boy, isi, omur, ters = 0, son = 0.9) {
    if (t < 0) return;
    const y = Math.min(1.5, this.yakin), K = kok(sd), kor = isi * (1 - 0.45 * this.gece * Math.min(1, t * 2)) * Math.exp(-t * Math.max(son, 0.6 * this.gece));
    for (let i = 0; i < n; i++) {
      const j = K + i * 9, b = -PI / 2 + (i & 1 ? 1 : -1) * ((i + 1) >> 1) / n * TAU + (RN[j & 1023] - 0.5) * 2.6 / n, m = R * (0.92 + 0.16 * RN[j + 1 & 1023]), q = t - 0.035 * RN[j + 2 & 1023];
      if (q <= 0) continue;
      const bas = omur + 0.7 * RN[j + 3 & 1023], bat = yumusak(bas, bas + 0.55, q);
      if (bat >= 0.995) continue;
      const S = Math.sin(b), sar = q < 0.5 ? Math.sin(q * 70 + i) * 1.6 * (1 - q * 2) : 0;
      YZ[1] = kor; YZ[2] = bat; YZ[4] = X + Math.cos(b) * m * MX + sar; YZ[5] = Y + S * m * MY; YZ[6] = boy * (0.72 + 0.56 * RN[j + 4 & 1023]) * y; YZ[7] = tasma(q >= KALK ? 1 : q / KALK) * (1 - 0.8 * bat); YZ[8] = RN[j + 5 & 1023] < ters ? b + PI : b;
      this._levhaB(S < 0.05 ? this.orta : this.on, this.L[(i * 5 + (sd | 0)) % 3]);
    }
  }

  /** Halka boyunca yerden fırlayan kaya dişleri (kıyametin son dalgası) */
  _disler(X, Y, R, n, t, sd, boy, isi, omur) {
    if (t < 0) return;
    const y = Math.min(1.45, this.yakin), K = kok(sd), kor = isi * Math.exp(-t * 0.7), kr = this.doku.klip.krater;
    for (let i = 0; i < n; i++) {
      const j = K + i * 9, b = -PI / 2 + (i & 1 ? 1 : -1) * ((i + 1) >> 1) / n * TAU + (RN[j & 1023] - 0.5) * 2.4 / n, m = R * (0.94 + 0.10 * RN[j + 1 & 1023]), q = t - 0.05 * RN[j + 2 & 1023], c = this.D[i & 1];
      if (q <= 0) continue;
      const bas = omur + 0.9 * RN[j + 3 & 1023], bat = yumusak(bas, bas + 0.7, q), p = tasma(q >= 0.13 ? 1 : q / 0.13) * (1 - bat), titre = q < 0.5 ? 1.8 * (1 - q * 2) : bat > 0 ? 0.9 * Math.sin(Math.min(1, bat) * PI) : 0;
      if (p < 0.02) continue;
      const S = Math.sin(b), C = Math.cos(b), s = boy * (0.78 + 0.44 * RN[j + 4 & 1023]) * y, ayna = C < -1e-3, kare = Math.round((Math.atan2(S, Math.abs(C)) / PI * 180 + 90) / 45), x = X + C * m * MX + Math.sin(q * 74 + i) * titre, z = Y + S * m * MY, g = S < 0.05 ? this.orta : this.on;
      YZ[4] = x; YZ[5] = z;
      if (this.kiyi.suB()) continue;                       // suda diş çıkmaz: o yanda yalnız su fışkırır (_fiskiye)
      // Dibinde yarılıp kabaran toprak: diş batınca çukuru kalır, sonra o da dolar
      YZ[0] = Math.min(1, q / 0.06) * (1 - yumusak(0.30, 0.95, bat)); YZ[1] = 0.5 * kor; YZ[2] = YZ[3] = 0; YZ[5] = z + 2; YZ[6] = (0.25 + 0.09 * RN[j + 5 & 1023]) * s; YZ[7] = (0.24 + 0.09 * RN[j + 6 & 1023]) * s; YZ[8] = sd + i * 1.7;
      this.alt.boya(this.ot, FX.YER).yerdeB(kr, 0);
      YZ[0] = 0.6 * Math.min(1, p); YZ[3] = 0.15; YZ[6] = (0.45 + 0.40 * p) * s; this._karaB();
      YZ[0] = 0.5 * (1 - 0.6 * this.gece); YZ[1] = YZ[2] = YZ[3] = 0; YZ[5] = z; YZ[6] = s; YZ[7] = Math.min(1, p); this.alt.boya(KOYU, FX.GOLGE).golgeB(c, kare, ayna, true);
      YZ[0] = 1; YZ[1] = kor; YZ[6] = s * Math.max(1, p); YZ[7] = p; g.boya(this.ot, FX.KABART).cikB(c, kare, ayna);
    }
  }

  /**
   * Savrulan topaklar: her biri kendi yayında uçar, döner, bir kez seker, yerde kalır, gömülür. r0 çıkış yarıçapı (m), hiz (m/sn), yuk ilk dikey hız (m/sn),
   * yon ve yay: savrulma yönü (yay ≥ 1: her yana; değilse yarı açı / π). Konum zamanın işlevidir
   */
  _topaklar(X, Y, n, t, sd, r0, hiz, yuk, boy, isi, omur, yon = 0, yay = 1) {
    if (t < 0 || t > omur + 0.4) return;
    const { alt, ust, T, ot, kiyi } = this, K = kok(sd), y = Math.min(1.8, this.yakin), son = Math.min(1, (omur + 0.4 - t) / 0.4), kor = isi * Math.exp(-t * 1.6), T0 = sd | 0;
    for (let i = 0; i < n; i++) {
      const j = K + i * 9, b = yay >= 1 ? (i + RN[j & 1023]) / n * TAU : yon + (RN[j & 1023] - 0.5) * 2 * yay * PI, C = Math.cos(b), S = Math.sin(b), v = hiz * (0.35 + 0.95 * RN[j + 1 & 1023]), w = yuk * (0.55 + 0.65 * RN[j + 2 & 1023]), tf = 2 * w / 11, s = boy * (0.45 + 0.95 * RN[j + 3 & 1023] * RN[j + 4 & 1023]) * y;
      YZ[4] = X + C * r0 * MX; YZ[5] = Y + S * r0 * MY;
      if (kiyi.suB()) continue;                            // sudan toprak kopmaz
      const tas = kiyi.kayaB() > 0.5;                       // kayadan yalnız çakıl kopar
      let m = r0 + v * Math.min(t, tf), z = 0, don = t;
      if (t < tf) z = w * t - 5.5 * t * t;
      else {
        YZ[4] = X + C * m * MX; YZ[5] = Y + S * m * MY;
        if (kiyi.suB()) {                                  // suya düşen topak batar: açık suda düştüğü yerde küçük bir sıçrama
          if (!this._acikSuB()) continue;
          YZ[0] = 0.85; YZ[6] = 0.17 * s + 0.07; YZ[7] = 0.85; YZ[8] = 0; YZ[9] = (t - tf) * 1.5; this._fiskiyeB(ust, (i & 1) > 0);
          continue;
        }
        const w2 = w * 0.30, t2 = 2 * w2 / 11, q = Math.min(t - tf, t2); m += v * 0.4 * q; z = Math.max(0, w2 * q - 5.5 * q * q); don = tf + 0.5 * q;
      }
      const x = X + C * m * MX, yy = Y + S * m * MY, kare = Math.floor(don * (9 + 9 * RN[j + 5 & 1023]) + i * 3) & 7, hava = z > 0.12;
      YZ[0] = 0.55 * son / (1 + 0.5 * z); YZ[3] = 0.3; YZ[4] = x + z * 0.8 * MX; YZ[5] = yy - z * 0.3 * MY; YZ[6] = (0.16 + 0.03 * z) * s; this._karaB();
      YZ[0] = son; YZ[1] = kor; YZ[2] = hava ? 1 : 0; YZ[3] = 0; YZ[4] = x; YZ[5] = yy - z * MY - 3 * s * son; YZ[6] = s * (0.5 + 0.5 * son); YZ[7] = 1; YZ[8] = 0;
      (hava ? ust : alt).boya(ot, FX.KABART).dikB(tas ? this.TAS : T[(i + T0) % 5], kare, (i & 1) > 0);
    }
  }

  /** Işınsal kıvılcımlar: r0'dan dışa fırlar, kuyruğu kısalarak söner. yon, yay: yönlü saçılma */
  _kivilcim(g, X, Y, n, t, dur, sd, r0, hiz, boy, a, yon = 0, yay = 1) {
    if (t < 0 || t >= dur) return;
    const w = 5.5 * this.cizgi, K = kok(sd);
    for (let i = 0; i < n; i++) {
      const j = K + i * 7, b = yay >= 1 ? (i + RN[j & 1023]) / n * TAU : yon + (RN[j & 1023] - 0.5) * 2 * yay * PI, d = dur * (0.45 + 0.55 * RN[j + 1 & 1023]), p = t / d;
      if (p >= 1) continue;
      const v = hiz * (0.5 + 0.8 * RN[j + 2 & 1023]), m = r0 + v * t * (1 - 0.35 * p), z = (1.2 + 2.6 * RN[j + 3 & 1023]) * t - 4.5 * t * t, l = boy * (0.6 + 0.8 * RN[j + 4 & 1023]) * (1 - p * 0.75), C = Math.cos(b), S = Math.sin(b);
      YZ[0] = a * (1 - p * p); YZ[1] = 1.7 - 1.1 * p; YZ[2] = YZ[3] = 0; YZ[4] = X + C * m * MX; YZ[5] = Y + S * m * MY - z * MY; YZ[6] = C * l * MX; YZ[7] = S * l * MY - (1.4 - 9 * t) * l * 6; YZ[8] = w;
      g.boya(BEYAZ, FX.KIVIL).kivilB();
    }
  }

  /** Yarıktan yükselen közler: R metre içinde doğar, salınarak söner. boy: ne kadar yükselirler (m) */
  _kozler(g, X, Y, R, n, t, sd, boy, a) {
    if (a <= 0.02) return;
    const w = 4.6 * this.cizgi, K = kok(sd);
    for (let i = 0; i < n; i++) {
      const j = K + i * 7, d = 0.8 + 0.7 * RN[j & 1023], f = t / d + RN[j + 1 & 1023], tur = Math.floor(f), p = f - tur, e = j + tur * 37, b = RN[e + 2 & 1023] * TAU, m = R * Math.sqrt(RN[e + 3 & 1023]), faz = p * 6 + i * 2.1, S = Math.sin(b) * m * MY, C = Math.cos(b) * m * MX;
      YZ[4] = X + C; YZ[5] = Y + S;
      if (this.kiyi.suB()) continue;
      YZ[0] = a * Math.min(1, p * 7) * (1 - p * p); YZ[1] = 1.5 - 0.95 * p; YZ[2] = YZ[3] = 0; YZ[4] = X + C + 0.16 * Math.sin(faz) * MX; YZ[5] = Y + S - boy * (0.1 + p * (0.6 + 0.5 * RN[e + 4 & 1023])) * MY;
      YZ[6] = Math.cos(faz) * 3; YZ[7] = -7 - 9 * RN[e + 5 & 1023]; YZ[8] = w * (0.7 + 0.6 * RN[e + 6 & 1023]);
      g.boya(BEYAZ, FX.KIVIL).kivilB();
    }
  }

  /**
   * Son yazılan yere yatan dörtgeni kayalıkta keser: parçayı küçük gözlere böler, köşe saydamlığını kaya payından alır. Altında kaya yoksa dokunmaz.
   * Çatlak, ezik ot ve dalga kayanın üstüne boyanmaz; yan yana açık gözler tek parça yazılır
   */
  _kes(g) {
    const n0 = g.n - 6, V = g.V, T = g.T, o = n0 * 8;
    if (n0 < 0) return;
    const ax = V[o], ay = V[o + 1], ux = V[o + 8] - ax, uy = V[o + 9] - ay, vx = V[o + 40] - ax, vy = V[o + 41] - ay;      // köşeler: 0 a, 1 b, 2 c, 5 d
    const x0 = ax + Math.min(0, ux) + Math.min(0, vx), x1 = ax + Math.max(0, ux) + Math.max(0, vx), y0 = ay + Math.min(0, uy) + Math.min(0, vy), y1 = ay + Math.max(0, uy) + Math.max(0, vy);
    if (!this.kiyi.kayaVar(x0, y0, x1, y1)) return;
    const boy = this.goz, K = KES, nx = Math.max(2, Math.min(30, Math.ceil(Math.sqrt(ux * ux + uy * uy) / boy))), ny = Math.max(2, Math.min(30, Math.ceil(Math.sqrt(vx * vx + vy * vy) / boy))), ayar = T[o + 6], renk = T[o + 7] & 0xffffff, al = T[o + 7] >>> 24;
    for (let i = 0; i < 4; i++) { K[i] = V[o + 2 + i]; K[4 + i] = V[o + 10 + i] - K[i]; K[8 + i] = V[o + 42 + i] - K[i]; }
    g.n = n0;
    let U = KES0, A = KES1;
    for (let j = 0; j <= ny; j++) {
      const q = j / ny;
      for (let i = 0; i <= nx; i++) { const p = i / nx; YZ[4] = ax + ux * p + vx * q; YZ[5] = ay + uy * p + vy * q; A[i] = 1 - this.kiyi.kayaB(); }
      if (j) for (let i = 0; i < nx; i++) {
        if (U[i] + U[i + 1] + A[i] + A[i + 1] < 0.02) continue;
        let k = i + 1;
        if (U[i] + A[i] > 1.98) while (k < nx && U[k] + A[k] > 1.98 && U[k + 1] + A[k + 1] > 1.98) k++;
        this._goz(g, i / nx, k / nx, (j - 1) / ny, q, U[i], U[k], A[k], A[i], ax, ay, ux, uy, vx, vy, ayar, renk, al);
        i = k - 1;
      }
      const t = U; U = A; A = t;
    }
  }

  /** _kes(): bölünen dörtgenin p0..p1 × q0..q1 gözü; köşe payları a b c d sırasıyla */
  _goz(g, p0, p1, q0, q1, wa, wb, wc, wd, ax, ay, ux, uy, vx, vy, ayar, renk, al) {
    if (g.n + 6 > g.cap) g.alloc(g.cap * 2);
    const V = g.V, T = g.T, K = KES;
    let o = g.n * 8;
    g.n += 6;
    for (let i = 0; i < 6; i++, o += 8) {
      const c = KOSE[i], p = c === 1 || c === 2 ? p1 : p0, q = c > 1 ? q1 : q0;
      V[o] = ax + ux * p + vx * q; V[o + 1] = ay + uy * p + vy * q;
      V[o + 2] = K[0] + K[4] * p + K[8] * q; V[o + 3] = K[1] + K[5] * p + K[9] * q; V[o + 4] = K[2] + K[6] * p + K[10] * q; V[o + 5] = K[3] + K[7] * p + K[11] * q;
      T[o + 6] = ayar; T[o + 7] = ((al * (c === 0 ? wa : c === 1 ? wb : c === 2 ? wc : wd) | 0) << 24) | renk;
    }
  }

  /** Yere yatan kızgın parça (kor yatağı, kor ok): (x, y) dünya pikseli, yon metre uzayında radyan, isi korun parlaklığı. Suda ve kayada çizilmez; dönen: çizildi mi */
  _korlu(c, x, y, boy, en, yon, a, isi) {
    YZ[4] = x; YZ[5] = y;
    if (a <= 0.01 || this.kiyi.suB()) return false;
    const k = a * (1 - this.kiyi.kayaB());
    if (k < 0.25) return false;
    YZ[0] = k; YZ[1] = isi; YZ[2] = YZ[3] = 0; YZ[6] = boy; YZ[7] = en; YZ[8] = yon;
    this.alt.boya(this.ot, FX.YER).yerdeB(c, 0);
    return true;
  }

  /** Kızgın kaya dişi: b yönüne yatık, p 0..1 yerden çıkışı. Kayada da biter, suda bitmez */
  _kizginDis(x, y, b, s, p, isi) {
    YZ[4] = x; YZ[5] = y;
    if (p < 0.03 || this.kiyi.suB()) return;
    const c = this.doku.klip.kordis || this.D[1], ayna = Math.cos(b) < -1e-3, kare = yonKare(b), alt = this.alt;
    YZ[0] = 0.6 * Math.min(1, p); YZ[3] = 0.15; YZ[5] = y + 1; YZ[6] = 0.52 * s; this._karaB();
    YZ[0] = 0.5 * (1 - 0.6 * this.gece); YZ[1] = YZ[2] = YZ[3] = 0; YZ[4] = x; YZ[5] = y; YZ[6] = s; YZ[7] = Math.min(1, p); alt.boya(KOYU, FX.GOLGE).golgeB(c, kare, ayna, true);
    YZ[0] = 1; YZ[1] = isi; YZ[6] = s * Math.max(1, p); YZ[7] = p; alt.boya(this.ot, FX.KABART).cikB(c, kare, ayna);
  }

  /** Yatağın üstünde yanıp sönen kısa alev; tohum j. guc 0..1 */
  _dil(x, y, j, s, guc) {
    const e = 0.5 + 0.35 * RN[j & 1023], f = this.now % 512 / e + RN[j + 1 & 1023], tur = Math.floor(f), h = RN[j + tur * 13 & 1023];
    YZ[0] = guc; YZ[1] = 1.05; YZ[4] = x + (RN[j + tur * 7 & 1023] - 0.5) * 0.9 * s * MX; YZ[5] = y; YZ[6] = s * (0.26 + 0.30 * h); YZ[7] = 1.1; YZ[8] = (h - 0.5) * 0.5; YZ[9] = (f - tur) * e; YZ[10] = e; YZ[11] = 2 + 3 * h; YZ[12] = 13;
    this._araB(this.ust, this.doku.klip.alev, FX.ATES, (tur & 1) > 0);
  }

  /**
   * Kaçılacak sınır: çevre boyunca aralıklı kor yatakları, aralarında kızgın kaya dişleri. Yatağın ortası tam r'dedir (sunucunun vurduğu alan).
   * dolu 0..1: korun ilerlemesi (dolunca vurur) · guc: dişin ve alevin payı (rakipte 1, dostta 0) · sik: yatak aralığı (1 sık) · yan 0..1: tepeden saat yönünde yanan pay · adet: yatak sayısı (0: çevreye göre)
   */
  _korSinir(X, Y, r, a, t, dolu, seed, guc, sik = 1, kucuk = 1, yan = 1, adet = 0) {
    const K = this.doku.klip, y = Math.min(1.8, this.yakin), s = y * kucuk * Math.min(1.28, 0.62 + r * 0.075), n = adet || Math.max(5, Math.round(TAU * r / (3.0 * s * sik))), T = kok(seed), gece = this.gece;
    for (let i = 0; i < n; i++) {
      const j = T + i * 11, pay = (i + 0.5) / n, b = (adet ? i + 1 : i + 0.5) / n * TAU - PI / 2 + (RN[j & 1023] - 0.5) * (adet ? 0.06 : 0.22) * TAU / n, C = Math.cos(b), S = Math.sin(b), x = X + C * r * MX, z = Y + S * r * MY;
      const ac = clamp01((t - 0.06 * RN[j + 1 & 1023]) / 0.09), sen = yan >= 1 ? 1 : clamp01((yan - pay) * n + 0.5), isi = (0.44 + 0.34 * guc + 0.52 * dolu * dolu) * (0.90 + 0.10 * Math.sin(this.now * 7 + i * 2.3)) * sen;
      if (ac <= 0) continue;
      const var_ = this._korlu(i & 1 ? K.koryatak1 : K.koryatak0, x, z, s * (0.55 + 0.45 * ac), s * 0.86, b + PI / 2 + (RN[j + 2 & 1023] < 0.5 ? PI : 0) + (RN[j + 3 & 1023] - 0.5) * 0.24, a * ac, isi);
      if (var_ && sen > 0.05) {
        YZ[0] = a * ac * sen * (0.14 + 0.12 * guc + 0.18 * dolu + 0.14 * gece) * (1 - 0.6 * this.kar); YZ[4] = x; YZ[5] = z; YZ[6] = 1.4 * s; this._lekeB(this.alt, KIZGIN);
        if (guc > 0) {
          const f = a * ac * sen * guc, g = 0.62 * s;                                        // iki uçta birer dil: her an en az biri yanar, sınır uzaktan da ateşinden okunur
          this._dil(x - S * g * MX, z + C * g * MY + 3, j + 5, 1.15 * s * (0.75 + 0.45 * dolu), f); this._dil(x + S * g * MX, z - C * g * MY + 3, j + 50, s * (0.75 + 0.45 * dolu), f);
        }
      }
      if (guc > 0) {
        const d = b + PI / n, e = (0.78 + 0.34 * RN[j + 6 & 1023]) * s, q = clamp01((t - 0.03 - 0.07 * RN[j + 7 & 1023]) / 0.11);
        this._kizginDis(X + Math.cos(d) * r * MX, Y + Math.sin(d) * r * MY, d, e, tasma(q) * a * (0.80 + 0.20 * dolu) * (0.35 + 0.65 * sen), (0.66 + 0.44 * dolu) * sen);
      }
    }
  }

  /** Çevre boyunca toz bulutları; yay: dalga cephesinin yeri (m) */
  _tozlar(g, x, y, yay, n, t, dur, boy, a, seed, isi = 0) {
    const c = this.doku.klip.toz_puf, K = kok(seed);
    if (t < 0 || t >= dur) return;
    for (let i = 0; i < n; i++) {
      const j = K + i * 7, b = -PI / 2 + (i & 1 ? 1 : -1) * ((i + 1) >> 1) / n * TAU + (RN[j & 1023] - 0.5) * 0.5, m = yay * (0.9 + 0.16 * RN[j + 1 & 1023]), g0 = RN[j + 2 & 1023] * dur * 0.22;
      YZ[0] = a; YZ[1] = isi; YZ[4] = x + Math.cos(b) * m * MX; YZ[5] = y + Math.sin(b) * m * MY; YZ[6] = boy * (0.6 + 0.8 * RN[j + 3 & 1023]); YZ[7] = 1; YZ[8] = (RN[j + 4 & 1023] - 0.5) * 1.3; YZ[9] = t - g0; YZ[10] = dur - g0; YZ[11] = 3 * RN[j + 5 & 1023]; YZ[12] = 10.5;
      this._araB(g, c, FX.TOZ, (i & 2) > 0);
    }
  }

  /** Doku gelmeden: sınır aralıklı kısa çentiklerle görünür (oyun bilgisi beklemez) */
  _yedekSinir(s) {
    const ex = s.x + s.mx * s.l * MX, ey = s.y + s.my * s.l * MY, renk = s.foe ? KIZGIN : SICAK, a = s.foe ? 0.9 : 0.5;
    if (s.r) this._centik(ex, ey, s.r, renk, a);
    if (s.l) for (let o = -1; o <= 1; o += 2) for (let m = 0.6; m < s.l; m += 1.3) { const x = s.x + (s.mx * m - s.my * s.w * o) * MX, y = s.y + (s.my * m + s.mx * s.w * o) * MY; this.scene._fxKit?.g?.lineBetween(x, y, x + s.mx * 0.5 * MX, y + s.my * 0.5 * MY); }
  }

  _centik(x, y, r, renk, a) {
    const g = this.scene._fxKit?.g, n = Math.round(r * 3) + 6;
    if (!g) return;
    g.lineStyle(4 * Math.max(1, Math.min(4, 0.8 / this.scene.cameras.main.zoom)), renk, a);
    for (let i = 0; i < n; i++) { const b = i / n * TAU, c = b + TAU / n * 0.45; g.lineBetween(x + Math.cos(b) * r * MX, y + Math.sin(b) * r * MY, x + Math.cos(c) * r * MX, y + Math.sin(c) * r * MY); }
  }

  // ================================================================ hazırlık

  _castCiz(s) {
    const { alt, orta, ust } = this, foe = s.foe, p = clamp01(s.t / s.dur), sol = s.out ? 1 - s.out / 0.16 : 1, a = sol * Math.min(1, 0.5 + s.t / 0.09), nabiz = 0.85 + 0.15 * Math.sin(this.now * 14);
    if (s.l) {                                             // kendi mızrağımızın yolunu vuruşa kadar nişan tutar (nisan.js → tut)
      if (!(this.scene._fxKit.nisan.tut && this.scene.unitSprites.get(s.unitId)?.ownerId === store.myPlayerId)) this._castHat(s, p, a, nabiz);
      return;
    }
    if (s.ab === 'banner') { this._sancakIniyor(s, p); if (!foe) return; }
    const rx = s.r * MX, ry = s.r * MY, ax = s.seed % 2 < 1 ? 1 : -1, ay = s.seed % 4 < 2 ? 1 : -1, doom = s.ab === 'doom', h = p * p;
    // Alan kavrulup çöker; süre yerden okunur: korlu çatlak ortadan sınıra yürür, vardığı an vurur
    this._kara(s.x, s.y, s.r * (foe ? 1 : 0.75), a * (foe ? 0.42 + 0.16 * p : 0.40 * p), foe ? 0.55 : 0); this._kes(alt);
    if (doom) alt.kahAc(this.casts.items.indexOf(s) & 3, s.x, s.y + 4, 74, 0.92 * sol);          // yarık atın ayağının dibinde parlamaz, kolları dışarıda açılır
    if (foe || s.ab !== 'banner') { alt.renk(BEYAZ, a * Math.min(1, foe ? 1 : p * 2.4)).ayar(FX.CATLAK, foe ? 0.62 + 0.70 * h : (doom ? 0.25 + 1.05 * h : 0.5 * p), 0, foe ? 0.16 + 0.86 * p : 0.10 + 0.36 * p).yarik(s.x, s.y, rx, ry, ax, ay); this._kes(alt); }
    if (foe && !doom) { alt.renk(BEYAZ, a * 0.9).ayar(FX.CATLAK, 0.5 + 0.7 * h, 0, 0.10 + 0.92 * p).yarik(s.x, s.y, rx * 0.74, ry * 0.74, -ax, ay); this._kes(alt); }
    if (doom) {                                            // üç dalganın yeri: içeride seyrek, küçük yataklar
      const R = abCfg('doom')?.radiiM;
      if (R && this.kucuk) for (let i = 0; i < R.length - 1; i++) this._korSinir(s.x, s.y, R[i], a * 0.9, s.t - 0.05 * (i + 1), foe ? p : 0.7 * p, s.seed + i * 3 + 1, 0, 2.0, 0.50);
    }
    this._korSinir(s.x, s.y, s.r, a, s.t, p, s.seed, foe ? 1 : 0, foe ? 1 : 1.12);
    if (!foe) {                                            // dostun sınırında yatakların arasında kalkan kabuk
      const n = Math.round(5 + s.r * 1.5), yy = Math.min(1.6, this.yakin);
      for (let i = 0; i < n; i++) { const b = (i + 0.8 * rnd(s.seed, i + 700)) / n * TAU, m = s.r + (rnd(s.seed, i + 710) - 0.5) * 0.5; this._levha(alt, this.L[i % 3], s.x + Math.cos(b) * m * MX, s.y + Math.sin(b) * m * MY, b + (rnd(s.seed, i + 720) - 0.5), (0.34 + 0.32 * rnd(s.seed, i + 730)) * yy, (0.30 + 0.5 * p) * a * clamp01((s.t - 0.10 * rnd(s.seed, i + 740)) / 0.10), 0.8 + 0.8 * p, 0); }
    }
    if (doom) {                                            // yer ısınır; topaklar kalkar, sonuna doğru levhalar yerinden oynar
      this._leke(orta, s.x, s.y, 2 + 5 * p, SICAK, a * (0.06 + 0.24 * h) * nabiz);
      this._leke(ust, s.x, s.y, 2 + 5 * p, SICAK, a * 0.12 * h * nabiz);
      this._titreyenler(s, 2.6, 11, yumusak(0.45, 1, p), a);
      this._yukselen(s, this._adet(22), 2.1, s.r * 0.62, h, a, 1.75);
      this._kozler(orta, s.x, s.y, 1.5 + 3 * p, this._adet(26), s.t, s.seed, 2.6, a * p);
      return;
    }
    if (s.ab !== 'quake') return;
    this._titreyenler(s, 2.35, 9, yumusak(0.3, 1, p) * 0.8, a);            // kısa hazırlık: topaklar yerden kesilir
    this._yukselen(s, this._adet(12), 1.2, s.r * 0.8, h, a, 1.4);
    this._leke(orta, s.x, s.y, 1.6 + p, SICAK, a * 0.3 * p);
  }

  /** Hazırlıkta yerinden oynayan levhalar: vuruştaki halkanın yeridir */
  _titreyenler(s, R, n, k, a) {
    if (k <= 0.02) return;
    for (let i = 0; i < n; i++) {
      const b = sirali(i, n) + (rnd(s.seed, i) - 0.5) * 2.6 / n, m = R * (0.92 + 0.16 * rnd(s.seed, i + 40)), tit = (0.5 + 0.5 * Math.sin(this.now * 46 + i * 2.1)) * 0.10;
      this._levha(this.alt, this.L[(i * 5 + (s.seed | 0)) % 3], s.x + Math.cos(b) * m * MX + Math.sin(this.now * 61 + i) * 1.3, s.y + Math.sin(b) * m * MY, b, 1.2 * (0.72 + 0.56 * rnd(s.seed, i + 20)), (0.26 + 0.40 * k + tit * k) * a, 0.4 + 0.9 * k, 0);
    }
  }

  /** Yerden kesilip asılı titreyen topaklar; h 0..1: kalkışın ilerlemesi */
  _yukselen(s, n, yuk, R, h, a, boy) {
    const y = Math.min(1.8, this.yakin), K = kok(s.seed), X = s.x, Y = s.y;
    for (let i = 0; i < n; i++) {
      const j = K + i * 7, b = i * 2.39996 + RN[j & 1023] * 0.8, m = R * (0.22 + 0.78 * RN[j + 1 & 1023]), z = yuk * h * (0.35 + 0.65 * RN[j + 2 & 1023]) + 0.03 * h * Math.sin(this.now * 38 + i * 1.7), sz = boy * (0.4 + 0.75 * RN[j + 3 & 1023]) * y * Math.min(1, h * 6);
      if (sz < 0.05) continue;
      const x = X + Math.cos(b) * m * MX, yy = Y + Math.sin(b) * m * MY;
      YZ[4] = x; YZ[5] = yy;
      if (this.kiyi.suB()) continue;
      YZ[0] = 0.5 * a; YZ[3] = 0.3; YZ[4] = x + z * 0.8 * MX; YZ[5] = yy - z * 0.3 * MY; YZ[6] = 0.17 * sz; this._karaB();
      YZ[0] = a; YZ[1] = 1.2 * h; YZ[2] = 1; YZ[3] = 0; YZ[4] = x; YZ[5] = yy - z * MY; YZ[6] = sz; YZ[7] = 1; YZ[8] = 0;
      this.ust.boya(this.ot, FX.KABART).dikB(this.T[i % 5], Math.floor(this.now * (3 + 3 * RN[j + 4 & 1023]) + i * 3) & 7, (i & 1) > 0);
    }
  }

  /**
   * Mızrağın hattı: ortasında uca doğru kızaran yarık, üstünde uca bakan kor oklar (kolları hattın gerçek enine açılır), ucunda patlama alanı.
   * Kor elden uca yürür: vardığı an mızrak saplanır
   */
  _castHat(s, p, a, nabiz) {
    const { alt } = this, K = this.doku.klip, foe = s.foe, ex = s.x + s.mx * s.l * MX, ey = s.y + s.my * s.l * MY, yon = Math.atan2(s.my, s.mx), l = Math.max(1, s.l - s.r * 0.92), bas = Math.min(1.1, l * 0.3), y = Math.min(1.7, this.yakin), g = foe ? 1 : 0.55, ac = clamp01(0.35 + s.t / 0.12);
    if (!foe) this._iz(s.x, s.y, ex - s.x, ey - s.y, s.l, bas / s.l, Math.max(bas / s.l, l * ac / s.l), 0.30 * y, 0.3 * a, 0.9 * a, 0.15);
    else {
      const c = K.korhat, D = 3.2 * 0.80 * y, son_ = l * ac;
      for (let m = bas; m < son_ - 0.01;) {
        const u = m / D % 1, n = Math.min(son_, m + 0.55, m + (1 - u) * D + 1e-4), q = (m + n) * 0.5 / s.l, uc = clamp01((m - bas + 0.1) / 0.8), x0 = s.x + s.mx * m * MX, y0 = s.y + s.my * m * MY, x1 = s.x + s.mx * n * MX, y1 = s.y + s.my * n * MY;
        alt.renk(this.ot, a * uc, a * clamp01((n - bas + 0.1) / 0.8)).ayar(FX.KABART, (0.14 + 0.28 * q + 0.40 * clamp01((p * 1.08 - q) * 7) * (0.35 + 0.65 * q)) * nabiz).yol(c, x0, y0, x1, y1, 1.15 * y, 1.15 * y, u, Math.min(1, u + (n - m) / D), s.mx, s.my);
        this._suKaya(alt, (x0 + x1) * 0.5, (y0 + y1) * 0.5);
        m = n;
      }
    }
    // Oklar: hattın eni ve yönü. Sırayla parlar, ışık uca akar
    const ara = 2.05 * y, n = Math.max(1, Math.floor((l - bas - 0.2) / ara)), E = s.w / 0.86;
    for (let i = 0; i < n; i++) {
      const m = l - 0.55 - (n - 1 - i) * ara, q = m / s.l, f = clamp01((s.t - 0.10 * q) / 0.08), ak = Math.exp(-Math.pow(((this.now * 1.7 - q * 1.6) % 1 + 1) % 1 * 3.2 - 0.4, 2)), x = s.x + s.mx * m * MX, z = s.y + s.my * m * MY;
      const isi = g * (0.46 + 0.40 * q + 0.32 * ak + 0.40 * clamp01((p * 1.08 - q) * 7));
      if (!this._korlu(K.korok, x, z, 1.12 * Math.min(1.35, y), E, yon, a * f, isi) || !foe) continue;
      YZ[0] = a * f * (0.10 + 0.16 * q + 0.12 * this.gece) * (1 - 0.6 * this.kar); YZ[4] = x; YZ[5] = z; YZ[6] = 1.25; this._lekeB(alt, KIZGIN);
      for (let o = -1; o <= 1; o += 2) {                    // hattın kenarı: her okun kolunun ucunda bir diş
        const xx = x + (-s.mx * 0.62 - s.my * s.w * o) * MX, zz = z + (-s.my * 0.62 + s.mx * s.w * o) * MY;
        this._kizginDis(xx, zz, Math.atan2(s.mx * o, -s.my * o), (0.52 + 0.16 * RN[kok(s.seed) + i * 2 + o & 1023]) * y, tasma(f) * a, isi);
      }
      this._dil(x + s.mx * 0.3 * MX, z + s.my * 0.3 * MY, kok(s.seed) + i * 17, 0.75 * y, a * f * (0.35 + 0.65 * q));
    }
    if (!s.r) return;
    const rx = s.r * MX, ry = s.r * MY, ax = s.seed % 2 < 1 ? 1 : -1;
    this._kara(ex, ey, s.r * 1.05, a * (0.30 + 0.25 * p) * g, 0.35); this._kes(alt);
    alt.renk(BEYAZ, a * g).ayar(FX.CATLAK, (0.55 + 0.75 * p) * g, 0, 0.30 + 0.70 * p).yarik(ex, ey, rx, ry, ax, 1); this._kes(alt);
    if (foe) { alt.renk(this.ot, a * ac).ayar(FX.KABART, 0.30 + 0.45 * p).yerde(K.krater, ex, ey, (0.30 + 0.14 * p) * s.r / 1.45, yon); this._kes(alt); this._leke(alt, ex, ey, s.r * 0.9, KIZGIN, a * (0.18 + 0.24 * p)); }
    this._korSinir(ex, ey, s.r, a, s.t, p, s.seed, foe ? 1 : 0, foe ? 0.95 : 1.1);
  }

  /** Son yazılan küçük dörtgeni suda ya da kayada geri alır */
  _suKaya(g, x, y) { YZ[4] = x; YZ[5] = y; if (this.kiyi.suB() || this.kiyi.kayaB() > 0.5) g.n -= 6; }

  // ================================================================ Yer Sarsan Darbe

  _yari(s, i) { return i <= 0 ? s.r0 : i === 1 ? s.r1 : s.r2; }

  /** Üst üste binen izlerde koyuluk birikmesin: üstüne her yeni darbe gelen iz belirgin soluklaşır */
  _izleriDuzenle(dt) {
    const P = this.darbeler;
    for (let i = 0; i < P.cap; i++) {
      const s = P.items[i];
      if (!s.live) continue;
      let to = 1;
      for (let j = 0; j < P.cap; j++) {
        const o = P.items[j];
        if (o === s || !o.live || o.t > s.t || (o.t === s.t && j < i)) continue;
        const R = (this._yari(s, s.n - 1) + this._yari(o, o.n - 1)) * 0.75, dx = (o.x - s.x) / MX, dy = (o.y - s.y) / MY;
        if (dx * dx + dy * dy < R * R) to *= 0.42;
      }
      s.k += (to - s.k) * Math.min(1, dt * 11);
    }
  }

  /** Ezik ot, krater, yarık: darbenin yerde kalan izi. son metre: yarığın yarıçapı, kr: kraterin boy çarpanı */
  _yerIzi(s, son, kr, ac, isi, bitis, sic) {
    const { alt, ust } = this, K = this.doku.klip, X = s.x, Y = s.y, k = s.k, seed = s.seed, ax = seed % 2 < 1 ? 1 : -1, ay = seed % 4 < 2 ? 1 : -1, izA = Math.min(1, s.t / 0.07) * bitis * k;
    if (this.kar < 0.4) alt.renk(this.ot, izA * 0.55).ayar(FX.ESYA).klip(K.ezik, seed % 2 < 1 ? 0 : 1, X, Y, son * 1.06 / K.ezik.r);
    if (this.kar < 0.4) this._kes(alt);
    this._kara(X, Y, son * 0.62, 0.34 * izA, 0); this._kes(alt);
    alt.renk(BEYAZ, Math.min(1, 0.75 + 0.25 * sic) * bitis * k).ayar(FX.CATLAK, isi, 0, ac).yarik(X, Y, son * MX, son * MY, ax, ay); this._kes(alt);
    if (s.n < 2) { alt.renk(BEYAZ, 0.95 * bitis * k).ayar(FX.CATLAK, isi, 0, ac).yarik(X, Y, son * 0.72 * MX, son * 0.72 * MY, -ax, ay); this._kes(alt); }          // ortası sık yarıklı
    alt.renk(this.ot, izA).ayar(FX.KABART, Math.min(1.5, isi) * 0.9).yerde(K.krater, X, Y, kr, seed); this._kes(alt);
    const korA = (s.n < 2 ? 0.46 + 0.16 * clamp01((this.cizgi - 1) / 0.9) : 0.26 + 0.5 * this.gece) * Math.min(1, s.n < 2 ? isi : sic) * Math.sqrt(k);
    if (korA > 0.02) { ust.renk(BEYAZ, korA).ayar(FX.KOR, isi, 0, ac).yarik(X, Y, son * MX, son * MY, ax, ay); this._kes(ust); }
  }

  _sarsCiz(s) {
    const { alt, orta, on, ust } = this, K = this.doku.klip, X = s.x, Y = s.y, t = s.t, k = s.k, seed = s.seed, r = s.r0, y = Math.min(1.5, this.yakin), az = calm?.matches ? 0.45 : 1;
    const gece = this.gece, bitis = 1 - clamp01((t - s.dur + 1.2) / 1.2), uz = clamp01((this.cizgi - 1) / 0.9), sic = clamp01(1 - t / (2.8 + 0.8 * gece)), isi = t < 0.3 ? 2 - t * 1.6 : 1.52 * (1 - yumusak(1.15, 3.3 + 0.5 * gece, t)), kk = 0.4 + 0.6 * k;
    this._yerIzi(s, r, 1.22, ease(clamp01(t / 0.16)), isi, bitis, sic);
    // Işık: tek kısa çakış komutanın arkasında, kalanı yarıktan
    if (t < 0.17) { const q = 1 - t / 0.17; this._leke(orta, X, Y - 0.2 * MY, 3.4, 0xffd9a0, 0.95 * q * az); this._leke(ust, X, Y, r * 1.1, SICAK, 0.42 * q * az); }
    this._leke(ust, X, Y, r * (0.8 + 0.25 * gece), COLORS.ember, (0.22 * Math.exp(-t * 2.2) + 0.20 * gece + 0.12 * uz) * sic * k * az);
    if (uz > 0) this._leke(ust, X, Y + 0.3 * MY, 1.5 + 0.9 * uz, 0xff7a2a, 0.62 * uz * Math.min(1, isi) * k * az);          // uzakta levhaların arasında orta çukurun koru okunur
    alt.dalga(X, Y, r * 1.35, ease(clamp01(t / 0.34)), 1.45 * y, this._dalgaRenk(TOPRAKLI), clamp01((0.5 - t) / 0.3), 0.5); this._kes(alt);
    // Yer sökülür: iki levha halkası; ikincisi cepheyle gelir
    this._levhalar(X, Y, 2.3, 9, t, seed, 1.22, 2, 1.7, 0.55, 0.45);
    this._levhalar(X, Y, r * 0.86, Math.max(8, this._adet(11)), t - 0.075, seed + 31, 0.98, 1.8, 1.35, 0.85, 0.5);
    // Fışkıran toprak: arkada yüksek, yanlarda dışa yatık, önde alçak
    this._fiskiye(orta, t, X - 0.1 * MX, Y - 0.75 * MY, 1.75 * y, 0, 1.1 * Math.exp(-t * 7), seed % 2 < 1, kk);
    for (let i = 0; i < 2; i++) { const o = i ? 1 : -1; this._fiskiye(orta, t - 0.015, X + o * 1.75 * MX, Y - 0.15 * MY, 1.25 * y, o * 0.42, 0.9 * Math.exp(-t * 7), i > 0, kk); this._fiskiye(on, t - 0.03, X + o * 1.35 * MX, Y + 1.15 * MY, 0.85 * y, o * 0.5, 0.6 * Math.exp(-t * 7), i < 1, kk); }
    this._topaklar(X, Y, this._adet(18), t, seed, 1.2, 5.2, 6.6, 1.15, 1.5, 2.4);
    this._topaklar(X, Y, this._adet(12), t - 0.06, seed + 9, r * 0.75, 2.6, 4.2, 0.8, 0.8, 2.1);
    this._kivilcim(ust, X, Y, this._adet(16), t, 0.42, seed, 1.1, 9, 0.75, 0.95 * az);
    // Levha diplerinde alçak, kısa toz: perde değil, savrulan ince toprak
    if (this.kucuk) this._tozlar(ust, X, Y, r * (0.7 + 0.32 * ease(clamp01(t / 0.35))), this._adet(9), t - 0.05, 0.75, 0.85 * y, 0.42 * kk, seed, 0.4 * Math.exp(-t * 5));
    // Yarıkta kısa alevler: yeri, boyu, doğuşu ve ömrü dağınık; ikisi komutanın önünde
    for (let j = 0; j < 9; j++) {
      const on_ = j > 6, b = on_ ? 0.5 + 2.1 * rnd(seed, j + 40) : -PI * (0.04 + 0.92 * rnd(seed, j + 40)), m = 0.7 + 1.9 * rnd(seed, j + 41), h = rnd(seed, j + 42), C = Math.cos(b);
      this._ara(on_ ? on : orta, K.alev, t - 0.30 * h * rnd(seed, j + 43), 0.30 + 0.55 * rnd(seed, j + 44), 2 + 4 * rnd(seed, j + 45), 12.5, X + C * m * MX, Y + Math.sin(b) * m * MY * 0.8, (on_ ? 0.42 : 0.40 + 1.15 * h * h) * y, 0.95 * kk, FX.ATES, 1.06, (j & 1) > 0, 0.9 + 0.45 * h, C * 0.35 + (rnd(seed, j + 46) - 0.5) * 0.5);
    }
    for (let j = 0; j < 2; j++) this._ara(orta, K.duman, t - 0.24 - j * 0.2, 1.5, 3, 13.5, X + (j ? 0.7 : -0.6) * MX, Y - 0.8 * MY, 0.9 * y, 0.36 * k, FX.TOZ, 0.4 * Math.exp(-t * 2.4), j > 0, 1.1, j ? 0.2 : -0.2);
    this._kozler(ust, X, Y, 2.8, this._adet(16), t, seed, 2.4, 0.95 * k * clamp01(t * 6) * clamp01((2.4 - t) / 1.4));
  }

  // ================================================================ Kıyamet Darbesi

  /** Üç dalganın her biri başka bir şeydir: 1 yumruk (beyaz çakış, sökülen levha), 2 ateş duvarı, 3 yerden fırlayan kaya tacı */
  _kiyametCiz(s) {
    const { alt, scene } = this, K = this.doku.klip, X = s.x, Y = s.y, t = s.t, k = s.k, seed = s.seed, son = s.r2, y = Math.min(1.5, this.yakin), az = calm?.matches ? 0.45 : 1;
    const bitis = 1 - clamp01((t - s.dur + 1.8) / 1.8), sic = clamp01(1 - t / 6.4), isi = t < 0.35 ? 2 - t * 2 : 1.3 * Math.pow(sic, 1.15), kk = 0.35 + 0.65 * k;
    let ac = 0;
    for (let i = 0; i < 3; i++) {
      const q = t - i * DOOM_STEP;
      if (q < 0) break;
      const r = this._yari(s, i), once = i ? this._yari(s, i - 1) : 0;
      ac = (once + (r - once) * ease(clamp01(q / 0.16))) / son;
      if (s.wave <= i) { s.wave = i + 1; if (this._gorunur(X, Y)) kameraVur(scene, ITME.doom * (i === 1 ? 0.8 : 1), i === 0 ? 0 : i === 1 ? 1 : -0.8, i === 0 ? 1 : 0.45, i === 2 ? 0.5 : 0.24); }
    }
    this._yerIzi(s, son, 1.75, ac, isi, bitis, sic);
    if (this.kar < 0.4 || t > 0.3) for (let i = 0; i < 5; i++) {            // dışarıda dağınık yanık
      const b = (i + rnd(seed, i)) / 5 * TAU, m = son * (0.52 + 0.22 * rnd(seed, i + 6));
      alt.renk(BEYAZ, 0.55 * bitis * k * clamp01((t - m / son * 0.4) * 8)).ayar(FX.ESYA).klip(K.yanik, i & 1, X + Math.cos(b) * m * MX, Y + Math.sin(b) * m * MY, (1.6 + 1.2 * rnd(seed, i + 12)) / K.yanik.r, 1, (i & 2) > 0); this._kes(alt);
    }
    this._kiyamet1(s, son, kk, y, az);
    if (t > DOOM_STEP) this._kiyamet2(s, kk, y, az);
    if (t > 2 * DOOM_STEP) this._kiyamet3(s, son, kk, y, az);
    this._kiyametSonrasi(s, X, Y, son, k, sic, y);
  }

  // Her dalga ayrı işlev: V8 küçük işlevin içindeki çağrıları satır içine alır, sayılar yığında kutulanmaz

  /** 1: yumruk */
  _kiyamet1(s, son, kk, y, az) {
    const { alt, orta, on, ust } = this, X = s.x, Y = s.y, t = s.t, k = s.k, seed = s.seed, sic = clamp01(1 - t / 6.4);
    if (t < 0.2) { const q = 1 - t / 0.2; this._leke(orta, X, Y - 0.3 * MY, 5.4, 0xfff0d8, q * az); this._leke(ust, X, Y, s.r0 * 1.5, 0xffd9a0, 0.6 * q * az); }
    this._leke(ust, X, Y, son * 0.95, COLORS.ember, (0.08 + 0.26 * Math.exp(-t * 2)) * sic * k * az);
    alt.dalga(X, Y, son * 1.25, ease(clamp01(t / 0.62)), 2.2 * y, this._dalgaRenk(KORLU), 0.9 * clamp01((0.9 - t) / 0.4), 0.30); this._kes(alt);
    this._levhalar(X, Y, 2.6, 10, t, seed, 1.36, 2, 3.4, 0.25);
    this._fiskiye(orta, t, X, Y - 0.9 * MY, 2.5 * y, 0, 1.6 * Math.exp(-t * 6), seed % 2 < 1, kk, 1.15);
    for (let i = 0; i < 2; i++) { const o = i ? 1 : -1; this._fiskiye(orta, t - 0.015, X + o * 2.0 * MX, Y - 0.2 * MY, 1.7 * y, o * 0.45, 1.3 * Math.exp(-t * 6), i > 0, kk); this._fiskiye(on, t - 0.03, X + o * 1.6 * MX, Y + 1.35 * MY, 1.05 * y, o * 0.55, Math.exp(-t * 6), i < 1, kk); }
    this._topaklar(X, Y, this._adet(16), t, seed, 1.4, 6.2, 8.2, 1.35, 2, 3.2);
    this._kivilcim(ust, X, Y, this._adet(20), t, 0.5, seed, 1.4, 13, 1.1, az);
  }

  /** 2: ateş duvarı */
  _kiyamet2(s, kk, y, az) {
    const { ust } = this, K = this.doku.klip, X = s.x, Y = s.y, t1 = s.t - DOOM_STEP, seed = s.seed, r = s.r1, alevD = 0.62;
    if (t1 < alevD) {
      this._kl(ust, K.alev_halka, t1, alevD, X, Y, r * 0.98 / K.alev_halka.r, 0.95 * kk, FX.ATES, 1.2 - 0.75 * clamp01(t1 / alevD), BEYAZ, false, 1.08, 0.5);      // aşınma 0,5: suyun üstünde yanmaz
      this._kl(ust, K.alev_halka, t1 - 0.05, alevD * 0.9, X, Y, r * 0.84 / K.alev_halka.r, 0.6 * kk, FX.ATES, 0.95 - 0.7 * clamp01(t1 / alevD), BEYAZ, true, 1.14, 0.5);
    }
    if (t1 < 0.95) {
      const n = Math.max(8, Math.round(22 * this.bol)), T = kok(seed);
      for (let j = 0; j < n; j++) {                        // cephede yalayan diller: boyları karışık, dışa yatık
        const e = T + j * 9, b = -PI / 2 + (j & 1 ? 1 : -1) * ((j + 1) >> 1) / n * TAU + (RN[e & 1023] - 0.5) * 9 / n, m = r * (0.74 + 0.2 * RN[e + 1 & 1023]), q = t1 - 0.05 * (m / r) - 0.07 * RN[e + 2 & 1023], al = 0.44 + 0.34 * RN[e + 3 & 1023];
        if (q < 0 || q >= al) continue;
        const kb = RN[e + 4 & 1023], u = q < 0.16 ? q / 0.16 : 1, mm = m * (0.70 + 0.30 * (1 - (1 - u) * (1 - u))), C = Math.cos(b);
        YZ[4] = X + C * mm * MX; YZ[5] = Y + Math.sin(b) * mm * MY;
        if (this.kiyi.suB()) continue;
        YZ[0] = kk; YZ[1] = 1.08; YZ[6] = 1.15 * y * (0.5 + 1.0 * kb * kb); YZ[7] = 1.12; YZ[8] = C * 0.5 + (RN[e + 5 & 1023] - 0.5) * 0.7; YZ[9] = q; YZ[10] = al; YZ[11] = 4 + 3 * RN[e + 6 & 1023]; YZ[12] = 13.5;
        this._araB(ust, K.alev, FX.ATES, (j & 2) > 0);
      }
    }
    this._levhalar(X, Y, 5.6, Math.max(9, this._adet(15)), t1 - 0.02, seed + 31, 1.26, 1.8, 2.9, 0.8);
    this._topaklar(X, Y, this._adet(14), t1, seed + 17, 4.4, 4.4, 6.0, 1.1, 1.6, 2.8);
    this._leke(ust, X, Y, r * 1.1, SICAK, 0.34 * Math.exp(-t1 * 5) * az);
  }

  /** 3: kaya tacı. Dişin arkasından tek hamlede yükselen toprak; keseği ayrı uçar, dişi örtmez. Suya taşan yanda su fışkırır */
  _kiyamet3(s, son, kk, y, az) {
    const { orta, on, ust } = this, X = s.x, Y = s.y, t2 = s.t - 2 * DOOM_STEP, seed = s.seed, n = Math.max(5, this._adet(8)), T = kok(seed + 3), kor = 0.7 * Math.exp(-t2 * 6);
    if (t2 < 0.85) for (let j = 0; j < n; j++) {
      const e = T + j * 7, b = -PI / 2 + (j & 1 ? 1 : -1) * ((j + 1) >> 1) / n * TAU + (RN[e & 1023] - 0.5) * 0.7, C = Math.cos(b), S = Math.sin(b), h = RN[e + 1 & 1023];
      YZ[0] = kk; YZ[1] = kor; YZ[4] = X + C * son * 0.96 * MX; YZ[5] = Y + (S * son * 0.96 - 0.25) * MY; YZ[6] = (0.80 + 0.85 * h) * y; YZ[7] = 1.15; YZ[8] = C * 0.20; YZ[9] = (t2 - 0.09 * RN[e + 2 & 1023]) * (1.15 + 0.35 * (1 - h));
      this._fiskiyeB(S < 0.05 ? orta : on, (j & 1) > 0);
    }
    this._disler(X, Y, son * 0.90, Math.max(10, this._adet(18)), t2, seed + 53, 1.62, 1.9, 2.3);
    this._topaklar(X, Y, this._adet(22), t2, seed + 71, son * 0.82, 2.6, 8.8, 1.15, 1.2, 2.6);
    if (this.kucuk) this._tozlar(ust, X, Y, son * (0.86 + 0.18 * ease(clamp01(t2 / 0.4))), this._adet(14), t2 - 0.04, 0.95, 1.25 * y, 0.5 * kk, seed + 5, 0.3 * Math.exp(-t2 * 4));
    this._leke(ust, X, Y, son * 1.05, COLORS.ember, 0.26 * Math.exp(-t2 * 6) * az);
  }

  /** Ateş sütunu, incelen duman, yarık boyunca kısa alevler ve kor */
  _kiyametSonrasi(s, X, Y, son, k, sic, y) {
    const { orta, ust } = this, K = this.doku.klip, seed = s.seed, t = s.t, T = kok(seed + 7), y2 = this.yakin * this.yakin;
    const n = Math.max(4, Math.round(13 * this.bol));
    if (t > 0.6 && sic > 0.12) for (let j = 0; j < n; j++) {
      const i = T + j * 9, d = 0.9 + 0.5 * RN[i & 1023], f = t * 0.9 + RN[i + 1 & 1023] * d, tur = Math.floor(f / d), e = i + tur * 41, b = -PI / 2 + (j & 1 ? 1 : -1) * ((j + 1) >> 1) / n * TAU + RN[e + 2 & 1023] * 0.7, m = son * (0.18 + 0.55 * RN[e + 3 & 1023]);
      YZ[4] = X + Math.cos(b) * m * MX; YZ[5] = Y + Math.sin(b) * m * MY;
      if (this.kiyi.suB()) continue;
      YZ[0] = k * Math.min(1, sic * 1.8); YZ[1] = 1.25; YZ[6] = (0.42 + 0.72 * Math.pow(RN[e + 4 & 1023], 1.6)) * y2; YZ[7] = 1.2; YZ[8] = (RN[e + 5 & 1023] - 0.5) * 0.5; YZ[9] = f - tur * d; YZ[10] = d; YZ[11] = 8; YZ[12] = 14.5;
      this._araB(ust, K.alev, FX.ATES, (j & 1) > 0);
    }
    // Duman: ince, yarı saydam üç dört sütun; arkadaki askerler ve can çubukları okunur kalır
    const dn = Math.max(2, Math.round(4 * this.bol));
    if (t < 3.2) for (let j = 0; j < dn; j++) {
      const i = T + 200 + j * 7, q = t - 0.25 - j * 0.22, yan = ((j + 0.5) / dn - 0.5) * 3.4 + (RN[i & 1023] - 0.5) * 0.7;
      YZ[0] = 0.40 * k; YZ[1] = 0.8 * Math.exp(-q * 2.4); YZ[4] = X + yan * MX; YZ[5] = Y - (0.7 + 0.8 * RN[i + 1 & 1023]) * MY; YZ[6] = (0.95 + 0.45 * RN[i + 2 & 1023]) * y; YZ[7] = 1.15; YZ[8] = yan * 0.06; YZ[9] = q; YZ[10] = 1.6 + 0.6 * RN[i + 3 & 1023]; YZ[11] = 2 + 2 * RN[i + 4 & 1023]; YZ[12] = 14;
      this._araB(orta, K.duman, FX.TOZ, (j & 1) > 0);
    }
    if (t < 1.05) {
      for (let j = 0; j < 13; j++) {
        const i = T + 300 + j * 7, h = j / 12, q = t - 0.01 - h * 0.17, d = 0.5 + 0.34 * RN[i & 1023], yan = (RN[i + 1 & 1023] - 0.5) * 3.2 * (1 - 0.6 * h), u = q / d;
        if (q < 0 || q >= d) continue;
        YZ[0] = 1; YZ[1] = 1.04; YZ[4] = X + yan * MX; YZ[5] = Y - (0.45 + h * 2.4 + 0.8 * (1 - (1 - u) * (1 - u))) * MY * y; YZ[6] = (1.8 - 0.6 * h + 0.5 * RN[i + 2 & 1023]) * y; YZ[7] = 1.1; YZ[8] = yan * 0.14 + (RN[i + 3 & 1023] - 0.5) * 0.4; YZ[9] = q; YZ[10] = d; YZ[11] = 3 + 2 * RN[i + 4 & 1023]; YZ[12] = 12.5;
        this._araB(orta, K.alev, FX.ATES, (j & 1) > 0);
      }
      if (this.gece > 0.05) this._leke(ust, X, Y - 2 * MY * y, 2.8 * y, SICAK, 0.5 * this.gece * (1 - t / 1.05));        // orta katmanı gece perdesi karartır
    }
    this._kozler(ust, X, Y, son * 0.82, this._adet(34), t, seed, 3.0, k * clamp01(t * 3) * Math.min(1, sic * 1.5));
  }

  // ================================================================ Gök Mızrağı

  /** Mızrağın saplandığı kare: ses, kamera, donma birlikte */
  _saplandi(s) {
    s.vurdu = true;
    if (!this._gorunur(s.tx, s.ty)) return;
    kameraVur(this.scene, ITME.spear, (s.tx - s.x) / MX, (s.ty - s.y) / MY, 0.3);
    vurusTut(this.scene, this.scene.unitSprites.get(s.id), 60);
    this.scene._playSfxThrottled('spear', 200);
  }

  /** Uçuşta ucun hattaki payı: mızrak elden çıkar, komutanın içinden geçmez */
  _ucus(l, p) { const b = Math.min(0.5, 2.1 / l); return b + (1 - b) * p; }

  _mizrakCiz(s) {
    const { alt, on, ust } = this, K = this.doku.klip, X = s.tx, Y = s.ty, t = s.t, seed = s.seed, y = Math.min(1.6, this.yakin), az = calm?.matches ? 0.45 : 1, ayna = seed % 2 < 1;
    const dx = X - s.x, dy = Y - s.y, l = Math.sqrt(dx * dx / MX / MX + dy * dy / MY / MY) || 1, ux = dx / MX / l, uy = dy / MY / l, yon = Math.atan2(uy, ux), sol = 1 - clamp01((t - s.dur + 0.8) / 0.8);
    // Hat: mızrağın altında yarılan ot; ucuyla birlikte açılır
    const p = clamp01(s.g / UCUS), bas = Math.min(0.8, 1.3 / l), ucu = Math.max(bas, p), iz = clamp01((2.6 - t) / 0.9);
    this._iz(s.x, s.y, dx, dy, l, bas, ucu, 0.52 * Math.min(1.7, this.cizgi), 0.25 * sol * iz, 0.95 * sol * iz, 0.15);
    for (let j = 0; j < 5; j++) {
      const q = s.g - UCUS * (j + 1) / 6, o = (j & 1 ? 1 : -1), f = (j + 1) / 6;
      this._fiskiye(ust, q, s.x + dx * f, s.y + dy * f, (0.42 + 0.2 * rnd(seed, j)) * y, ux * 0.5 + o * 0.25, 0, j & 1, 0.95);
    }
    if (t < 0.22) {                                         // havada kalan parlak yol
      const q = 1 - clamp01(t / 0.22), f = this._ucus(l, p), ox = -uy * 0.24 * y * MX, oy = ux * 0.24 * y * MY, h = 60 * (1 - p * p), hx = s.x + dx * f - ux * 0.5 * MX, hy = s.y + dy * f - uy * 0.5 * MY - h, cx = hx + ux * 0.62 * MX, cy = hy + uy * 0.62 * MY;
      ust.renk(0xdcebff, 0.8 * q * q * az).ayar(FX.LEKE).alan(hx + ox, hy + oy, s.x + ox * 0.2, s.y - 60 + oy * 0.2, s.x - ox * 0.2, s.y - 60 - oy * 0.2, hx - ox, hy - oy).alan(hx + ox, hy + oy, cx + ox * 0.1, cy + oy * 0.1, cx - ox * 0.1, cy - oy * 0.1, hx - ox, hy - oy);      // ucu sivrilerek söner
      for (let j = 0; j < 5; j++) this._leke(ust, s.x + dx * p * (j + 1) / 5, s.y + dy * p * (j + 1) / 5 - 40 * (1 - p * (j + 1) / 5), 0.9 + j * 0.12, SIMSEK, 0.34 * q * q * (j + 1) / 5 * az);
    }
    if (!s.vurdu) {                                         // uçuş
      const f = this._ucus(l, p), hx = s.x + dx * f, hy = s.y + dy * f, z = 60 * (1 - p * p), boy = (0.82 + 0.36 * p) * y;            // elden çıkar, bakana yaklaşırken irileşir
      this._kara(hx - ux * 1.2 * MX + 34 * (1 - p), hy - uy * 1.2 * MY - 10 * (1 - p), 0.7, 0.35);
      const sol_ = ux < 0 ? -1 : 1, ex = ux * MX * sol_, ey = uy * MY * sol_;           // sola uçarken aynalanır: flama hep aşağı sarkar
      ust.renk(s.renk, 1).ayar(FX.TAKIM, 0, sol_ < 0 ? 0.506 : 0).klip(K.mizrak_u, 0, hx, hy - z, boy * Math.sqrt(ex * ex + ey * ey) / MX, 1, sol_ < 0, Math.atan2(ey, ex));
      return;
    }
    // Saplandığı yer: krater hattın yönünde uzar, ileri doğru levha yarım halkası açılır
    const izA = Math.min(1, t / 0.05) * sol, sic = clamp01(1 - t / 1.6);
    if (this.kar < 0.4) alt.renk(this.ot, izA * 0.5).ayar(FX.ESYA).klip(K.ezik, ayna ? 0 : 1, X, Y, s.r * 1.02 / K.ezik.r);
    alt.renk(this.ot, izA).ayar(FX.KABART, 0.9 * sic).yerde(K.krater, X + ux * 0.25 * MX, Y + uy * 0.25 * MY, 0.82, yon, 0.66);
    alt.dalga(X, Y, s.r * 1.5, ease(clamp01(t / 0.3)), 1.1 * y, this.sirt, 0.9 * clamp01((0.45 - t) / 0.3)); this._kes(alt);
    for (let i = 0; i < 7; i++) {
      const b = yon + (i & 1 ? 1 : -1) * ((i + 1) >> 1) * 0.60 + (rnd(seed, i) - 0.5) * 0.2, m = 1.32 + 0.3 * rnd(seed, i + 5), q = t - 0.02 * rnd(seed, i + 9), bat = yumusak(1.7 + 0.5 * rnd(seed, i + 12), 2.4 + 0.5 * rnd(seed, i + 12), q);
      if (q > 0 && bat < 0.99) this._levha(on, this.L[i % 3], X + Math.cos(b) * m * MX, Y + Math.sin(b) * m * MY, b, (0.62 + 0.26 * rnd(seed, i + 15)) * y, tasma(clamp01(q / KALK)) * (1 - 0.8 * bat), 1.2 * Math.exp(-q * 2), bat);
    }
    // Şimşek mızrağın gövdesinden iner: vuruşta iki kez çakar
    const cak = t < 0.42 ? 1 - t / 0.42 : 0;
    if (cak > 0) this._leke(ust, X, Y, s.r * 2.2, 0x7fb0ff, 0.55 * cak * (0.75 + 0.25 * Math.sin(t * 90)) * az);
    if (t < 0.15) this._leke(ust, X, Y - 10, s.r * 0.95, BEYAZ, 0.95 * (1 - t / 0.15) * az);
    this._fiskiye(on, t, X - ux * 0.1 * MX, Y - 0.25 * MY, 1.6 * y, ux * 0.38, 0.5 * Math.exp(-t * 8), ayna, 1, 1.05);
    this._fiskiye(ust, t - 0.02, X + ux * 0.7 * MX, Y + uy * 0.7 * MY, 1.1 * y, ux * 0.7, 0.3 * Math.exp(-t * 8), !ayna, 0.95);
    this._topaklar(X, Y, this._adet(16), t, seed, 0.5, 5.6, 5.8, 1.0, 0.8, 2.2, yon, 0.46);
    this._kivilcim(ust, X, Y, this._adet(12), t, 0.4, seed, 0.4, 10, 0.8, 0.95 * az, yon, 0.7);
    // Mızrak: saplanınca titrer, kurdelesi savrulur; sonunda ufalanıp gider
    const git = yumusak(s.dur - 0.75, s.dur - 0.1, t), sola = ux < -1e-3, tit = t < 1.4 ? 0.15 * Math.exp(-t * 3.4) * Math.sin(t * TAU * 11.5) : 0, kare = yonKare(yon), boy = 1.52 * Math.min(1.45, y);
    if (git < 0.99) {
      alt.renk(KOYU, 0.5 * (1 - git)).ayar(FX.GOLGE).golge(K.mizrak, kare, X, Y, boy, 1, sola);
      on.renk(s.renk, 1).ayar(FX.TAKIM, 0.9 * this.gece, (sola ? 0.506 : 0) + git * 0.48).klip(K.mizrak, kare, X, Y, boy, 1, sola, tit);
      this._yuk(X, Y, boy, t, kare, sola, git, az);
    }
    this._kl(ust, K.simsek_yer, t, 0.55, X, Y, s.r / K.simsek_yer.r, 1, FX.ISIK, 0, BEYAZ, ayna);
    this._kl(ust, K.simsek_yer, t - 0.16, 0.5, X, Y, s.r * 0.8 / K.simsek_yer.r, 0.8, FX.ISIK, 0, BEYAZ, !ayna);
    if (t > 0.4 && t < 1.7) {                               // mızrakta kalan yük: sönene dek kısa kollar atar
      const f = (t - 0.4) * 3.4, tur = Math.floor(f), q = f - tur, guc = 1 - (t - 0.4) / 1.3;
      this._kl(ust, K.simsek_yer, q, 0.7, X, Y - 4, (0.5 + 0.3 * rnd(seed, tur)) * s.r * 0.5 / K.simsek_yer.r, 0.85 * guc, FX.ISIK, 0, BEYAZ, (tur & 1) > 0);
      this._leke(ust, X, Y - 20, 1.3 * y, SIMSEK, 0.42 * guc * (1 - q * 0.6));
    }
    this._kl(ust, K.simsek, t, 0.42, X, Y, 1.15 * y, 1, FX.ISIK, 0, BEYAZ, ayna);
    this._kozler(ust, X, Y, 1.0, this._adet(9), t, seed, 1.9, clamp01((1.9 - t) / 1.2));
    if (this.kucuk) this._tozlar(ust, X, Y, s.r * 0.75, this._adet(5), t - 0.06, 0.7, 0.8 * y, 0.36, seed);
  }

  /** Mızrağın gövdesinde gezinen yük */
  _yuk(X, Y, boy, t, kare, sola, git, az) {
    const g = 1.6 * Math.exp(-t * 3.2) * (1 - git) * az, vx = SAP_X[kare] * (sola ? -1 : 1) * 2.6 * boy * MX, vy = -SAP_Y[kare] * 2.6 * boy * MY;
    for (let j = 1; j < 5; j++) this._leke(this.ust, X + vx * j * 0.21, Y + vy * j * 0.21, 0.6 * boy, SIMSEK, 0.30 * g);
  }

  /**
   * Yarılan toprak: saban dokusu iki uç arasında döşenir, hattın iki yanında hafifçe gezinir; başı ve ucu yumuşaktır.
   * p0..p1: hattın payı, en: dokunun boy çarpanı, a0 ve a1: başındaki ve sonundaki saydamlık
   */
  _iz(x, y, dx, dy, l, p0, p1, en, a0, a1, kay) {
    if (p1 <= p0 || (a0 <= 0.004 && a1 <= 0.004)) return;
    const c = this.doku.klip.oluk, g = this.alt, L = 6 * en / l, w = 2.9 * en, ox = -dy / MY / l * MX, oy = dx / MX / l * MY, uc = 0.8 / l, adim = 1.1 / l;            // L: bir döşemenin hattaki payı
    g.ayar(FX.KABART, 0);
    let q = p0, kq = 0, aq = 0, eq = w;
    for (let i = 0; q < p1 - 1e-4 && i < 64; i++) {
      const u = (q / L + kay) % 1;
      let s = Math.min(p1, q + adim, q + (1 - u) * L + 1e-4);
      if (q < p0 + uc) s = Math.min(s, p0 + uc);
      if (q < p1 - uc) s = Math.min(s, p1 - uc);
      if (s <= q) s = Math.min(p1, q + 1e-3);
      const as = (a0 + (a1 - a0) * s) * clamp01((s - p0) / uc) * clamp01((p1 - s) / uc), ks = 0.15 * en * Math.sin(s * l * 0.9 + kay * 40) + 0.09 * en * Math.sin(s * l * 2.3 + kay * 90), es = w * (1 + 0.13 * Math.sin(s * l * 1.3 + kay * 70) + 0.09 * Math.sin(s * l * 3.1 + kay * 23));
      if (!i) { kq = ks; eq = es; }
      g.renk(this.ot, aq, as).yol(c, x + dx * q + ox * kq, y + dy * q + oy * kq, x + dx * s + ox * ks, y + dy * s + oy * ks, eq, es, u, u + (s - q) / L, dx / MX / l, dy / MY / l);
      q = s; kq = ks; aq = as; eq = es;
    }
  }

  // ================================================================ Yarma

  /** Yarma yolunun p. payındaki nokta ve yönü → YER */
  _yolda(s, p) {
    const P = s.yol, q = p * YOL_N, i = Math.min(YOL_N - 1, q | 0), f = q - i, a = Math.max(0, i - 1) * 2, b = Math.min(YOL_N, i + 2) * 2, dx = (P[b] - P[a]) / MX, dy = (P[b + 1] - P[a + 1]) / MY, l = Math.sqrt(dx * dx + dy * dy);
    YER[0] = P[i * 2] + (P[i * 2 + 2] - P[i * 2]) * f; YER[1] = P[i * 2 + 1] + (P[i * 2 + 3] - P[i * 2 + 1]) * f; YER[2] = l > 1e-4 ? dx / l : 1; YER[3] = l > 1e-4 ? dy / l : 0;
  }

  _yolBoy(s) { let l = 0; const P = s.yol; for (let i = 0; i < YOL_N; i++) { const dx = (P[i * 2 + 2] - P[i * 2]) / MX, dy = (P[i * 2 + 3] - P[i * 2 + 1]) / MY; l += Math.sqrt(dx * dx + dy * dy); } return Math.max(0.3, l); }

  /** _iz() gibi, yarmanın eğri yolu boyunca: her kesit yolun o noktadaki yönüne diktir. l: yolun boyu (m), p1: açılan payı */
  _izYol(s, l, p1, en, a, kay) {
    if (p1 <= 0 || a <= 0.004) return;
    const c = this.doku.klip.oluk, g = this.alt, U = c.uv, D = g.D, L = 6 * en / l, w = 2.9 * en * 0.5, uc = Math.min(0.45, 0.8 / l), adim = 0.62 / l, W = U[2] - U[0];
    g.ayar(FX.YER, 0);
    let q = 0, aq = 0;
    this._yolda(s, 0);
    let x0 = YER[0] - YER[3] * w * MX, y0 = YER[1] + YER[2] * w * MY, x1 = YER[0] + YER[3] * w * MX, y1 = YER[1] - YER[2] * w * MY;
    for (let i = 0; q < p1 - 1e-4 && i < 64; i++) {
      const u = (q / L + kay) % 1, n = Math.max(q + 1e-3, Math.min(p1, q + adim, q + (1 - u) * L + 1e-4)), k = w * (1 + 0.13 * Math.sin(n * l * 1.3 + kay * 70) + 0.09 * Math.sin(n * l * 3.1 + kay * 23)), m = 0.17 * en * Math.sin(n * l * 0.9 + kay * 40);
      this._yolda(s, Math.min(1, n));
      const C = YER[2], S = YER[3], an = a * clamp01(n / uc) * clamp01((p1 - n) / uc + (p1 >= 1 ? 0.25 : 0)), ax = YER[0] - S * (m + k) * MX, ay = YER[1] + C * (m + k) * MY, bx = YER[0] - S * (m - k) * MX, by = YER[1] + C * (m - k) * MY;
      g.renk(this.ot, aq, an);
      D[0] = x1; D[1] = y1; D[2] = bx; D[3] = by; D[4] = ax; D[5] = ay; D[6] = x0; D[7] = y0; D[8] = U[0] + W * u; D[9] = U[1]; D[10] = U[0] + W * Math.min(1, u + (n - q) / L); D[11] = U[3]; D[12] = D[14] = C; D[13] = D[15] = S; g._yaz();
      q = n; aq = an; x0 = ax; y0 = ay; x1 = bx; y1 = by;
    }
  }

  _yarmaCiz(s) {
    const { alt, ust } = this, K = this.doku.klip, t = s.t, sur = s.sur, bas = clamp01(t / sur), seed = s.seed, sol = clamp01((s.dur - t) / 1.1), y = Math.min(1.5, this.yakin), W = 0.95, l = this._yolBoy(s);
    this._izYol(s, l, bas, 1.12 * Math.min(1.35, y), sol, 0.3);
    this._yolda(s, bas); const hx = YER[0], hy = YER[1], ux = YER[2], uy = YER[3], ox = -uy * MX, oy = ux * MY, yon = Math.atan2(uy, ux);      // atın yeri ve baktığı yön
    if (!s.vurdu && t >= sur) { s.vurdu = true; if (this._gorunur(s.tx, s.ty)) kameraVur(this.scene, ITME.breach * 1.2, ux, uy, 0.26); }
    // İki yana devrilen levhalar ve savrulan toprak: atın geçtiği an sökülür
    const n = Math.max(3, this._adet(Math.min(13, Math.round(l * 1.35))));
    for (let i = 0; i < n; i++) {
      const p = (i + 0.4 + 0.4 * rnd(seed, i)) / n, q = t - p * sur, o = i & 1 ? 1 : -1;
      if (q < 0) break;
      this._yolda(s, p);
      const ux = YER[2], uy = YER[3], ox = -uy * MX, oy = ux * MY, x = YER[0] + ox * W * o, z = YER[1] + oy * W * o, b = Math.atan2(ux * o, -uy * o) + (rnd(seed, i + 3) - 0.5) * 0.7;
      const bat = yumusak(1.5 + 0.8 * rnd(seed, i + 6), 2.2 + 0.8 * rnd(seed, i + 6), q);
      if (bat < 0.99) this._levha(alt, this.L[i % 3], x + ox * 0.3 * o, z + oy * 0.3 * o, b, (0.62 + 0.3 * rnd(seed, i + 9)) * y, tasma(clamp01(q / 0.11)) * (1 - 0.8 * bat), 0, bat);
      this._fiskiye(ust, q * 1.35, x, z, (0.52 + 0.34 * rnd(seed, i + 12)) * y, -uy * o * 0.85 + ux * 0.3, 0, (i & 2) > 0, 0.9, 0.9);
      this._topaklar(x, z, 3, q, seed + i * 7, 0.2, 4.6, 5.0, 1.15, 0, 2.4, b - o * 0.35, 0.2);
    }
    if (t < sur + 0.12) {                                   // atın göğsünde kabaran toprak dalgası
      const a = clamp01(t / 0.06) * clamp01((sur + 0.12 - t) / 0.12), f = 4.6 + (t * 14 % 2.4), c = K.toprak;
      for (let o = -1; o <= 1; o += 2) ust.renk(BEYAZ, a).ayar(FX.TOZ).klip(c, f, hx + ux * 0.55 * MX + ox * 0.62 * o, hy + uy * 0.55 * MY + oy * 0.62 * o, 0.74 * y, 0.85, o > 0, -uy * o * 0.75 + ux * 0.45);
      alt.dalga(hx, hy, 3.4, 0.74, 1.0 * y, this._dalgaRenk(0x7c7440), 0.7 * a, yon, 0.34); this._kes(alt);
      this._kivilcim(ust, hx, hy, 6, (t * 3.1) % 0.3, 0.3, seed + Math.floor(t * 3.1 / 0.3), 0.5, 7, 0.6, 0.7 * a, yon + PI, 0.4);
    }
    if (this.kucuk) for (let i = 0, k = Math.max(2, this._adet(Math.min(8, Math.round(l)))); i < k; i++) {      // alçak, çabuk dağılan ince toz
      const p = (i + 0.5) / k, q = t - p * sur - 0.04, o = i & 1 ? 1 : -1;
      if (q < 0) break;
      this._yolda(s, p); const px = YER[0], pz = YER[1], ox = -YER[3] * MX, oy = YER[2] * MY;
      this._ara(ust, K.toz_puf, q, 0.8, 3, 10.5, px + ox * (0.5 + 0.8 * ease(clamp01(q / 0.7))) * o, pz + oy * (0.5 + 0.8 * ease(clamp01(q / 0.7))) * o, (0.7 + 0.4 * rnd(seed, i + 19)) * y, 0.24, FX.TOZ, 0, (i & 2) > 0, 0.8, (rnd(seed, i + 39) - 0.5));
    }
    // Hattın sonu: önüne yığdığı toprak ve kırılan yer
    const q = t - sur + 0.05;
    if (q > 0) {
      const g = tasma(clamp01(q / 0.12));
      alt.renk(this.ot, Math.min(1, q / 0.05) * sol).ayar(FX.KABART).yerde(K.yigin, s.tx + ux * (s.kiy ? 0.1 : 0.5) * MX, s.ty + uy * (s.kiy ? 0.1 : 0.5) * MY, 1.0 * g * y, yon, 1.08 * g * y); this._kes(alt);
      for (let i = 0; i < 5; i++) {
        const b = yon + (i & 1 ? 1 : -1) * ((i + 1) >> 1) * 0.52, m = 1.55, w = q - 0.02 * i, bat = yumusak(1.6 + 0.12 * i, 2.3 + 0.12 * i, w);
        if (w > 0 && bat < 0.99) this._levha(alt, this.L[(i + 1) % 3], s.tx + Math.cos(b) * m * MX, s.ty + Math.sin(b) * m * MY, b, (0.72 + 0.2 * rnd(seed, i + 70)) * y, tasma(clamp01(w / KALK)) * (1 - 0.8 * bat), 0, bat);
      }
      const ile = s.kiy ? -0.35 : 0.9;                      // engelde at durur: toprak önünde kabarır, suya ve kayalığa taşmaz
      this._fiskiye(ust, q, s.tx + ux * ile * MX, s.ty + uy * ile * MY, (s.kiy ? 0.9 : 1.15) * y, ux * (s.kiy ? 0.25 : 0.6), 0, seed % 2 < 1);
      this._topaklar(s.tx, s.ty, this._adet(s.kiy ? 7 : 12), q, seed + 91, s.kiy ? 0 : 0.7, s.kiy ? 1.6 : 5.0, s.kiy ? 4.2 : 5.4, 1.1, 0, 2.4, yon, s.kiy ? 1 : 0.34);
      this._kivilcim(ust, s.tx, s.ty, 8, q, 0.34, seed + 5, 0.4, 9, 0.7, 0.8, yon, 0.4);
    }
  }

  // ================================================================ Nara, Boru, Sancak, fetih, kalkan: otu tarayan ses

  /** Dalganın rengi; karda hep karın kendi beyazıdır */
  _dalgaRenk(renk) { return !renk || this.kar > 0.4 ? this.sirt : renk; }

  _nefesCiz(s) {
    const { alt, ust } = this, K = this.doku.klip, t = s.t, X = s.x, Y = s.y, r = s.r, seed = s.seed, tur = s.tur, W = DALGA[tur], y = Math.min(1.8, this.yakin), son = clamp01((s.dur - t) / 0.9), az = calm?.matches ? 0.6 : 1, kar = this.kar, gece = this.gece;
    const yay = s.yay, yonlu = yay < 1, hiz = W.hiz, C = Math.cos(s.yon), S = Math.sin(s.yon), renk = this._dalgaRenk(tur === 2 && s.renk ? karis(W.don, acik(s.renk), 0.16) : W.don);
    // Ot ezik kalır: iz cepheyle büyür; borunun izi yönünde yelpaze gibi açılır
    if (kar < 0.6) {
      const p = ease(clamp01(t / hiz)), e = r * (tur === 4 ? 0.42 : 0.92) * (0.3 + 0.7 * p);
      if (!yonlu) { alt.renk(this.ot, 0.5 * p * son * (1 - kar)).ayar(FX.ESYA).klip(K.ezik, seed % 2 < 1 ? 1 : 0, X, Y, e / K.ezik.r); this._kes(alt); }
      else for (let i = 0; i < 3; i++) { const m = r * (0.24 + 0.27 * i), g = clamp01((t - 0.12 * i - 0.08) / 0.16); alt.renk(this.ot, 0.52 * g * son * (1 - kar)).ayar(FX.ESYA).klip(K.ezik, i & 1, X + C * m * MX, Y + S * m * MY, r * (0.15 + 0.10 * i) / K.ezik.r); this._kes(alt); }
    }
    // Basınç dalgaları: ardı ardına, her biri bir öncekinden zayıf. Boru hedefe doğru üfler, ilk yay borunun ağzında doğar
    const R = yonlu ? r * 1.12 : tur === 4 ? r * 0.62 : r, kal = W.en * (yonlu ? 1 + 0.30 * gece : 1) * y, ilk = yonlu ? 0.045 : 0.10;
    for (let i = 0; i < W.n; i++) {
      const q = t - i * W.ara;
      if (q < 0 || q > hiz * 1.5) continue;
      const p = ilk + 1.02 * ease(clamp01(q / (hiz * 1.35))), a = (1 - 0.14 * i) * Math.min(1, q / 0.03) * clamp01((hiz * 1.5 - q) / (hiz * 0.5)) * az;
      alt.dalga(X, Y, R, p, (kal - 0.14 * i) * (yonlu ? 0.45 + 0.55 * clamp01(q / 0.18) : 1), renk, a, yonlu ? s.yon : W.yirt, yay); this._kes(alt);
      if (yonlu) {                                          // yayın sırtında, askerlerin önünde de seçilen savrulan ince toprak
        const m = R * p, n = this._adet(5);
        if (this.kucuk) for (let j = 0; j < n; j++) { const b = s.yon + ((j + rnd(seed + i, j)) / n - 0.5) * 1.5 * yay * PI; this._ara(ust, K.toz_puf, q - 0.04, hiz * 1.25, 1, 9.5, X + Math.cos(b) * m * MX, Y + Math.sin(b) * m * MY, (0.42 + 0.40 * clamp01(q / 0.5)) * y, (0.40 - 0.08 * i + 0.2 * kar) * az, FX.TOZ, 0.06 * (1 - gece), (j & 1) > 0, 0.7, C * 0.35); }
      }
      else if (this.kucuk && tur < 4) this._tozlar(ust, X, Y, R * p, this._adet(tur === 2 ? 14 : 18), q, hiz * 1.45, (tur === 2 ? 0.62 : 0.72) * y, (0.40 - 0.09 * i + 0.16 * kar) * az, seed + i * 3);      // cepheyle koşan alçak toz
      if (i > 1 && !this.kucuk) continue;
      // Cephenin kopardığı ot ve topaklar: dalga varınca hoplar
      const n = this._adet(tur === 4 ? 6 : yonlu ? 9 : 12);
      for (let j = 0; j < n; j++) {
        const b = yonlu ? s.yon + (rnd(seed + i, j) - 0.5) * 1.7 * yay * PI : (j + rnd(seed + i, j)) / n * TAU, m = R * (0.25 + 0.7 * rnd(seed + i, j + 20)), w = q - hiz * 1.35 * (1 - Math.sqrt(Math.max(0, 1 - Math.min(1, (m / R - ilk) / 1.02)))), u = w / 0.42;
        if (u < 0 || u >= 1) continue;
        const z = (yonlu ? 1.25 : 0.9) * Math.sin(u * PI) * (0.4 + 0.6 * rnd(seed + i, j + 40)), kx = X + Math.cos(b) * (m + 0.6 * u) * MX, ky = Y + Math.sin(b) * (m + 0.6 * u) * MY, sz = (0.3 + 0.35 * rnd(seed + i, j + 60)) * y * Math.min(1, (1 - u) * 5);
        this._kara(kx + z * 0.8 * MX, ky - z * 0.3 * MY, 0.15 * sz, 0.45, 0.3);
        if (this.kiyi.su(kx, ky)) continue;
        ust.renk(this.ot, 1).ayar(FX.KABART, 0, 1).dik(this.kiyi.kaya(kx, ky) > 0.5 ? this.TAS : this.T[j % 3], (j + Math.floor(u * 7)) & 7, kx, ky - z * MY, sz);
      }
    }
    if (this.kucuk && tur === 4 && t < 0.78) this._tozlar(ust, X, Y, R * (0.12 + 0.98 * ease(clamp01(t / (hiz * 1.35)))), this._adet(22), t, 0.78, 0.74 * y, 0.46, seed);         // darbenin kaldırdığı toz cepheyle koşar
    if (tur === 4) { this._kalkanDarbe(s, X, Y, t, seed, az); return; }
    if (tur < 2 && t < 0.3) this._leke(ust, X + C * 0.5 * MX, Y - 46 + S * 0.3 * MY, 1.5, 0xffe2b0, 0.4 * (1 - t / 0.3) * az);                       // sesin çıktığı an
    if (yonlu) for (let j = 0; j < 3; j++) {                // borunun ağzından hedefe boşalan nefes
      const q = t - j * W.ara, m = 0.9 + 3.4 * ease(clamp01(q / 0.42));
      this._ara(ust, K.toz_puf, q, 0.42, 1, 9, X + C * m * MX, Y - 50 * (1 - 0.45 * clamp01(q / 0.42)) + S * m * MY, (0.34 + 0.9 * q) * y, 0.55 * az, FX.TOZ, 0.5, C < 0, 0.75, S * 0.4);
    }
    if (tur === 3) {
      this._leke(ust, X, Y, r * 0.9, SICAK, 0.34 * Math.sin(Math.min(1, t / 1.2) * PI) * az);
      this._kozler(ust, X, Y, r * 0.75, this._adet(22), t, seed, 2.8, clamp01(t * 4) * clamp01((s.dur - t) / 1));
    }
  }

  /** Komutanın kalkanını yere vurması: ayağının dibinde kırılan yer, çelik kıvılcımı, iki yana sıçrayan toprak. Askerlerin kalkanları koruma.js'te */
  _kalkanDarbe(s, X, Y, t, seed, az) {
    const { alt, orta, on, ust } = this, K = this.doku.klip, y = Math.min(1.5, this.yakin), son = clamp01((s.dur - t) / 0.4), z = Y + 10;
    this._kara(X, z, 1.5, 0.45 * son * Math.min(1, t / 0.05), 0);
    alt.renk(BEYAZ, son).ayar(FX.CATLAK, 1.1 * Math.exp(-t * 3), 0, 0.2 + 0.8 * ease(clamp01(t / 0.12))).yarik(X, z, 1.9 * MX, 1.9 * MY, seed % 2 < 1 ? 1 : -1, 1);
    for (let i = 0; i < 6; i++) {
      const b = sirali(i, 6) + 0.3, bat = yumusak(0.6, 1.05, t);
      if (bat < 0.99) this._levha(Math.sin(b) < 0.05 ? orta : alt, this.L[i % 3], X + Math.cos(b) * 1.35 * MX, z + Math.sin(b) * 1.35 * MY, b, (0.42 + 0.16 * rnd(seed, i)) * y, tasma(clamp01(t / KALK)) * (1 - 0.8 * bat), 0.6 * Math.exp(-t * 4), bat);
    }
    for (let o = -1; o <= 1; o += 2) this._fiskiye(o > 0 ? on : ust, t, X + o * 0.8 * MX, z + 4, 0.7 * y, o * 0.7, 0, o > 0, 0.9, 0.8);
    this._kivilcim(ust, X, z, 12, t, 0.34, seed, 0.3, 8, 0.6, 0.95 * az);
    if (t < 0.14) this._leke(ust, X, z, 1.7, 0xfff0d0, 0.7 * (1 - t / 0.14) * az);
    this._topaklar(X, z, this._adet(7), t, seed, 0.6, 3.0, 3.6, 0.7, 0.4, 0.9);
  }

  // ================================================================ sancak

  _sancakDik(ev, x, y, renk, foe) {
    const s = this._sancakYuva(String(ev.ownerId), x, y) || this.sancaklar.take();
    s.id = String(ev.ownerId); s.x = x; s.y = y; s.r = ev.rm || 5; s.dur = ev.dur || abCfg('banner')?.dur || 10; s.renk = renk; s.foe = foe; s.t = 0; s.son = -1; s.kalan = 1; s.gordu = false;
  }

  _sancakYuva(id, x, y) {
    const P = this.sancaklar;
    if (P.count) for (let i = 0; i < P.cap; i++) { const s = P.items[i]; if (s.live && s.id === id && s.son < 0 && Math.abs(s.x - x) < 8 && Math.abs(s.y - y) < 8) return s; }
    return null;
  }

  /** Direğin yeri: alanın merkezi komutanın durduğu yerdir, direk gövdesinden geçmesin diye yanına dikilir */
  _direkX(x, s) { return x + 1.05 * s * MX; }

  /** Hazırlığın sonunda gökten inen sancak: dikildiği an yere değer */
  _sancakIniyor(s, p) {
    const k = clamp01((s.t - (s.dur - 0.17)) / 0.17), y = 1.12 * Math.min(2.2, this.yakin), x = this._direkX(s.x, y), z = s.y - 0.15 * MY, a = Math.min(1, k * 3) * (s.out ? Math.max(0, 1 - s.out / 0.02) : 1);
    this._kara(x, z, (0.5 + 0.5 * (1 - k)) * y, 0.6 * p, 0);
    if (k <= 0 || a <= 0.01) return;
    this._sancakGovde(x, z, y, sayi(store.players?.[this.scene.unitSprites.get(s.unitId)?.ownerId]?.color || '#fcd34d'), a, 0, 0, 210 * (1 - k) * (1 - k), 0);
  }

  /** Direk, kumaş ve gölge. ac 0..1: kumaşın açılması; yuk: yerden yükseklik (piksel); egim: radyan */
  _sancakGovde(x, y, s, renk, a, ac, faz, yuk, egim) {
    const { alt, ust } = this, K = this.doku.klip, c = K.sancak, d = K.sancak_ac, D = K.sancak_direk, yy = y - yuk, gol = 0.5 * a * (1 - 0.6 * this.gece) / (1 + yuk * 0.01);
    alt.renk(KOYU, gol).ayar(FX.GOLGE).golge(D, 0, x + yuk * 0.9, y - yuk * 0.3, s);
    ust.renk(BEYAZ, a).ayar(FX.KABART).dik(D, 0, x, yy, s, 1, false, egim);
    if (ac < 1) {
      const f = ac * (d.n - 0.001);
      alt.renk(KOYU, gol).ayar(FX.GOLGE).golge(d, Math.floor(f), x + yuk * 0.9, y - yuk * 0.3, s);
      ust.renk(renk, a).ayar(FX.TAKIM, 0.95 * this.gece).klip(d, f, x, yy, s, 1, false, egim);
      return;
    }
    const f = faz * (c.fps || 14);
    alt.renk(KOYU, gol).ayar(FX.GOLGE).golge(c, Math.floor(f) % c.n, x, y, s);
    ust.renk(renk, a).ayar(FX.TAKIM, 0.95 * this.gece).klip(c, f, x, yy, s, 1, false, egim, true);
  }

  /** Dikili sancak oyuncunun özetinden okunur (heroes.commander.std): sonradan katılan da görür. Olay özetten önce gelir: o arada sancağı olay taşır */
  _sancaklar(dt, x0, x1, y0, y1, tum) {
    const P = this.sancaklar;
    for (const id in store.players) {
      const st = store.players[id].heroes?.commander?.std;
      if (!st || !(st.until > store.elapsed)) continue;
      const x = st.x * WORLD_SCALE, y = st.y * WORLD_SCALE;
      let s = this._sancakYuva(id, x, y);
      if (!s) {
        s = P.take();
        s.id = id; s.x = x; s.y = y; s.r = st.r; s.dur = abCfg('banner')?.dur || 10; s.renk = sayi(store.players[id].color || '#3b82f6'); s.foe = hostileTo(id); s.t = 2; s.son = -1; s.gordu = true;
      }
      s.gordu = true; s.r = st.r;
      s.kalan = clamp01((st.until - store.elapsed) / s.dur);
    }
    if (P.count) for (let i = 0; i < P.cap; i++) {
      const s = P.items[i];
      if (!s.live) continue;
      s.t += dt;
      if (s.son >= 0) { if ((s.son += dt) > 0.75) { P.drop(s); continue; } }
      else {
        const st = store.players?.[s.id]?.heroes?.commander?.std, var_ = st && st.until > store.elapsed && Math.abs(st.x * WORLD_SCALE - s.x) < 8 && Math.abs(st.y * WORLD_SCALE - s.y) < 8;
        if (!var_ && (s.gordu || s.t > 1)) s.son = 0;
      }
      if (s.x + s.r * MX < x0 || s.x - s.r * MX > x1 || s.y + s.r * MY < y0 || s.y - 220 > y1) continue;
      if (tum) this._sancakCiz(s);
      else this._centik(s.x, s.y, s.r, s.foe ? KIZGIN : SICAK, 0.6);
    }
  }

  _sancakCiz(s) {
    const { alt, orta, ust } = this, K = this.doku.klip, { x, y, r, foe, renk, t } = s, rx = r * MX, ry = r * MY, seed = x % 7, kap = s.son < 0 ? 0 : s.son / 0.75, a = 1 - yumusak(0.45, 1, kap), ac = clamp01(t / 0.45), nabiz = 0.5 + 0.5 * Math.sin(this.now * 2.4 + x), yy = Math.min(1.5, this.yakin), az = calm?.matches ? 0.5 : 1;
    // Sınır: kazıktan kazığa yatan tunç zincir, üstünde kazıkların sıcak ışığı. Rakibinki kor yatağı ve kızgın diştir; ikisi de süre geçtikçe tepeden başlayarak söner
    this._leke(alt, x, y, r * 1.05, foe ? KIZGIN : SICAK, (0.07 + 0.03 * nabiz + 0.06 * this.gece) * a * ac);
    if (foe) this._korSinir(x, y, r, a, t - 0.1, 0.45 + 0.15 * nabiz, seed, 0.8 * (1 - kap), 1, 0.80, s.kalan * (1 - kap), 12); else this._zincir(s, x, y, rx, ry, a, kap, yy);
    // Tunç kazıklar: çanağındaki kor, süresi geçince söner; kalan süre kaçının yandığından okunur
    const n = 12, k = 1.35 * yy;
    for (let i = 0; i < n; i++) {
      const j = (i * 5) % n, b = (j + 0.5) / n * TAU - PI / 2, q = t - 0.16 - 0.03 * j, p = tasma(clamp01(q / 0.14)) * (1 - yumusak(0.2, 0.8, kap));
      if (q <= 0 || p < 0.03) continue;
      const px = x + Math.cos(b) * rx, py = y + Math.sin(b) * ry;
      if (this.kiyi.su(px, py)) continue;
      const yanar = clamp01((s.kalan - (j + 0.5) / n) * n + 0.5) * (1 - kap);
      YZ[0] = 0.5 * p; YZ[3] = 0.15; YZ[4] = px; YZ[5] = py + 1; YZ[6] = 0.34 * k; this._karaB();
      YZ[0] = 0.45; YZ[1] = YZ[2] = YZ[3] = 0; YZ[5] = py; YZ[6] = k; YZ[7] = p; alt.boya(KOYU, FX.GOLGE).golgeB(K.kazik, 0, false, false);
      YZ[0] = 1; YZ[1] = 1.7 * yanar * (0.9 + 0.1 * Math.sin(this.now * 9 + j * 2)); YZ[6] = k; YZ[7] = p; alt.boya(BEYAZ, FX.KABART).cikB(K.kazik, 0, false);
      if (yanar > 0.02) { YZ[0] = ((foe ? 0.26 : 0.42) + 0.3 * this.gece) * yanar; YZ[4] = px; YZ[5] = py - 0.62 * k * MY; YZ[6] = 0.55 * k; this._lekeB(ust, foe ? KIZGIN : SICAK); YZ[0] = 0.26 * yanar; YZ[5] = py; YZ[6] = 0.9 * k; this._lekeB(alt, foe ? KIZGIN : SICAK); }
    }
    if (this.kucuk) this._kozler(ust, x, y, r * 0.85, 7, this.now, seed, 1.7, 0.6 * a * ac);        // iyileştiren sıcaklık: ağır ağır yükselen tek tük köz
    // Direk: saplanır, titrer, kumaşı açılır; süre bitince devrilmeden ağır ağır iner
    const S = 1.12 * Math.min(2.2, this.yakin), px = this._direkX(x, S), py = y - 0.15 * MY, tit = t < 1 ? 0.07 * Math.exp(-t * 5) * Math.sin(t * TAU * 7) : 0, dus = yumusak(0.1, 1, kap);
    this._kara(px, py, 0.6 * S, 0.55 * a, 0);
    this._leke(ust, px, py - 100 * S, r * 0.36, foe ? KIZGIN : SICAK, (0.10 + 0.04 * nabiz + 0.08 * this.gece) * a * ac);
    this._sancakGovde(px, py, S, renk, a, kap ? Math.max(0, 1 - kap * 2.4) : clamp01((t - 0.05) / 0.34), this.now + seed, 0, tit + dus * 0.10);
    alt.renk(this.ot, a).ayar(FX.KABART).dik(K.kaide, 0, px, py, 0.95 * S * tasma(clamp01(t / 0.08)));
    if (t < 2.4) {
      if (t < 0.13) this._leke(ust, px, py, 1.9 * yy, 0xffe2b0, 0.7 * (1 - t / 0.13) * az);
      for (let i = 0; i < 6; i++) { const b = sirali(i, 6), bat = yumusak(1.1, 1.7, t); if (bat < 0.99) this._levha(alt, this.L[i % 3], px + Math.cos(b) * 0.85 * yy * MX, py + Math.sin(b) * 0.85 * yy * MY, b, (0.44 + 0.16 * rnd(seed, i)) * yy, tasma(clamp01(t / KALK)) * (1 - 0.8 * bat), 0.5 * Math.exp(-t * 3), bat); }
      for (let o = -1; o <= 1; o += 2) this._fiskiye(o > 0 ? ust : orta, t, px + o * 0.45 * MX, py, 0.85 * yy, o * 0.5, 0, o > 0);
      this._topaklar(px, py, this._adet(9), t, seed + 4, 0.4, 3.4, 4.2, 0.8, 0.4, 1.8);
      this._kivilcim(ust, px, py, 9, t, 0.34, seed, 0.2, 7, 0.55, 0.9 * az);
    }
  }

  /** Dost sancağının sınırı: on iki parça zincir, kazıkla birlikte sırayla serilir; yanan kazıkların arasında ışığı alır */
  _zincir(s, x, y, rx, ry, a, kap, yy) {
    const c = this.doku.klip.zincir, alt = this.alt, n = 12;
    if (!c) return;
    for (let j = 0; j < n; j++) {
      const b0 = (j + 0.5) / n * TAU - PI / 2, b1 = b0 + TAU / n, ax = x + Math.cos(b0) * rx, ay = y + Math.sin(b0) * ry, dx = x + Math.cos(b1) * rx - ax, dy = y + Math.sin(b1) * ry - ay, mx = dx / MX, my = dy / MY, l = Math.sqrt(mx * mx + my * my), p = clamp01((s.t - 0.20 - 0.03 * ((j * 5) % n)) / 0.16);
      YZ[4] = ax + dx * 0.5; YZ[5] = ay + dy * 0.5;
      if (p <= 0 || this.kiyi.suB() || this.kiyi.kayaB() > 0.6) continue;
      const mzx = YZ[4], mzy = YZ[5], yanar = clamp01((s.kalan - (j + 0.5) / n) * n + 0.5) * (1 - kap), en = 1.15 * Math.min(1.7, yy * 1.1), boy = l * p / 2.32;
      YZ[0] = 0.5 * a * p; YZ[1] = YZ[2] = YZ[3] = 0; YZ[4] = mzx + 3; YZ[5] = mzy + 3; YZ[6] = boy; YZ[7] = en * 1.12; YZ[8] = Math.atan2(my, mx); alt.boya(KOYU, FX.YER).yerdeB(c, 0);
      for (let i = 1; i < 7; i++) alt.T[(alt.n - i) * 8 + 6] = FX.GOLGE << 24;                                                  // gölgesi: aynı parça, düz koyu
      YZ[0] = a * p; YZ[1] = 0.9 * yanar; YZ[4] = mzx; YZ[5] = mzy; YZ[7] = en; alt.boya(BEYAZ, FX.YER).yerdeB(c, 0);
      if (yanar > 0.02) { YZ[0] = (0.16 + 0.16 * this.gece) * yanar * a; YZ[4] = mzx; YZ[5] = mzy; YZ[6] = 0.85 * yy; this._lekeB(alt, SICAK); }
    }
  }

  /** Borunun hedefi: yere saplanan flama; dibinde kırılan yer. Kumaşı rüzgârda, süresi bitince batar */
  _isaretCiz(s) {
    const { alt, ust } = this, K = this.doku.klip, c = K.flama, t = s.t - 0.13, y = Math.min(2.2, this.yakin), S = 1.12 * y, k = clamp01(s.t / 0.13), a = Math.min(1, s.t / 0.05), kap = yumusak(s.dur - 0.4, s.dur, s.t), yuk = 190 * (1 - k) * (1 - k), tit = t > 0 && t < 1 ? 0.10 * Math.exp(-t * 5) * Math.sin(t * TAU * 8) : 0, sola = false;
    this._kara(s.x, s.y, 0.7 * y * (0.6 + 0.4 * k), 0.55 * (1 - kap), 0);
    alt.renk(KOYU, 0.5 * a * (1 - kap)).ayar(FX.GOLGE).golge(K.flama_direk, 0, s.x + yuk * 0.9, s.y - yuk * 0.3, S, 1 - kap); alt.golge(c, Math.floor(this.now * c.fps) % c.n, s.x + yuk * 0.9, s.y - yuk * 0.3, S, 1 - kap);
    ust.renk(BEYAZ, a * (1 - kap)).ayar(FX.KABART).dik(K.flama_direk, 0, s.x, s.y - yuk + kap * 60, S, 1, sola, tit);
    ust.renk(s.renk, a * (1 - kap)).ayar(FX.TAKIM, 0.8 * this.gece).klip(c, this.now * c.fps + s.seed, s.x, s.y - yuk + kap * 60, S, 1, false, tit, true);
    if (t < 0) return;
    const iz = clamp01((s.dur - s.t) / 0.6);
    alt.renk(this.ot, iz * Math.min(1, t / 0.05)).ayar(FX.KABART, 0.7 * Math.exp(-t * 1.6)).yerde(K.krater, s.x, s.y, 0.46 * y, s.seed);
    for (let i = 0; i < 6; i++) { const b = sirali(i, 6) + 0.2, bat = yumusak(s.dur - 1, s.dur - 0.5, s.t); if (bat < 0.99) this._levha(alt, this.L[i % 3], s.x + Math.cos(b) * 0.95 * y * MX, s.y + Math.sin(b) * 0.95 * y * MY, b, (0.5 + 0.18 * rnd(s.seed, i)) * y, tasma(clamp01(t / KALK)) * (1 - 0.8 * bat), 0.9 * Math.exp(-t * 2), bat); }
    if (t < 0.13) this._leke(ust, s.x, s.y, 1.9 * y, 0xffe2b0, 0.7 * (1 - t / 0.13));
    alt.dalga(s.x, s.y, 3.4 * y, ease(clamp01(t / 0.4)), 1.1 * y, this._dalgaRenk(TOPRAKLI), 0.9 * clamp01((0.55 - t) / 0.3), 0.35); this._kes(alt);
    this._fiskiye(ust, t, s.x, s.y + 2, 1.0 * y, 0.1, 0, false, 0.95);
    this._topaklar(s.x, s.y, this._adet(9), t, s.seed + 2, 0.4, 3.6, 4.2, 0.85, 0.4, 1.9);
    this._kivilcim(ust, s.x, s.y, 10, t, 0.34, s.seed, 0.2, 7, 0.6, 0.9);
    this._leke(ust, s.x, s.y, 1.7 * y, SICAK, 0.22 * iz * (0.8 + 0.2 * Math.sin(s.t * 9)));
  }

  // ================================================================ sıradan dövüş

  /** Çarpışma hattı: yeni doğan her birkaç savuruştan biri (combat.js → slashes) vurulanın ayağının dibinden alçak toz kaldırır */
  _ayakTozu(dt) {
    const L = this.scene._fxKit?.slashes, P = this.ayaklar, c = this.doku.klip.toz_puf;
    if (L?.count) {
      const her = L.count > 14 ? 4 : L.count > 6 ? 3 : 2;
      for (let i = 0; i < L.cap; i++) {
        const h = L.items[i];
        if (!h.live || h.t || h.toh % her) continue;
        const s = P.take(), C = Math.cos(h.ang);
        s.x = h.x + C * h.l * 0.7; s.y = h.y + Math.sin(h.ang) * h.l * 0.7 + 24; s.yon = C < 0 ? -1 : 1; s.seed = h.toh * 0.37 % 61; s.t = 0;
      }
    }
    if (!P.count) return;
    const y = Math.min(1.7, this.yakin), D = 1.0, guc = 0.72;
    for (let i = 0; i < P.cap; i++) {
      const s = P.items[i];
      if (!s.live) continue;
      if ((s.t += dt) >= D) { P.drop(s); continue; }
      const K = kok(s.seed), u = s.t / D, ac = 1 - (1 - u) * (1 - u);
      for (let j = 0; j < 3; j++) {                        // ikisi askerlerin altında yayılır, küçüğü ayağın önünde kalır
        const q = K + j * 5, o = j === 1 ? -1 : 1;
        YZ[0] = guc * (j === 2 ? 0.7 : 1); YZ[1] = 0; YZ[4] = s.x + s.yon * o * (8 + (26 + 20 * RN[q & 1023]) * ac) * y; YZ[5] = s.y + (RN[q + 1 & 1023] - 0.4) * 14; YZ[6] = (j === 2 ? 0.46 : 0.80 + 0.30 * RN[q + 2 & 1023]) * y; YZ[7] = 0.6; YZ[8] = 0; YZ[9] = s.t; YZ[10] = D; YZ[11] = 1 + 2 * RN[q + 3 & 1023]; YZ[12] = 10.5;
        this._araB(j === 2 ? this.ust : this.alt, c, FX.TOZ, s.yon * o < 0);
      }
    }
  }

  // ================================================================ ağır vuruş

  /** Vuruşun yönünde saçılan kıvılcım ve kopan toprak: kimin kime vurduğu bellidir */
  _carpmaCiz(s) {
    const { ust } = this, t = s.t, g = s.buyuk ? 1.35 : 1, y = Math.min(1.6, this.yakin), yon = Math.atan2(s.dy, s.dx), x = s.x - s.dx * 12, z = s.y - 26;
    if (t < 0.09) this._leke(ust, x, z, 0.75 * g * y, 0xfff0d0, 0.9 * (1 - t / 0.09));
    this._kivilcim(ust, x, z, s.buyuk ? 11 : 7, t, 0.32, s.seed, 0.1, 8.5 * g, 0.62 * g, 1, yon, 0.26);
    this._topaklar(s.x, s.y, s.buyuk ? 5 : 3, t, s.seed, 0.15, 3.6 * g, 3.2, 0.6, 0, 0.12, yon, 0.24);
    this._ara(ust, this.doku.klip.toz_puf, t, 0.45, 2, 9, s.x + s.dx * 14 * (1 + t * 3), s.y + s.dy * 8 + 2, 0.62 * g * y, 0.4, FX.TOZ, 0, s.dx < 0, 0.75, 0);
  }
}
