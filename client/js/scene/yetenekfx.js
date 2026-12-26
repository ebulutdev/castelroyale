// Komutan yeteneklerinin kuşbakışı görüntüsü (docs/KUSBAKISI_EFEKT.md §4): toz, alev, şimşek, yarık, kazınmış sınır.
// Işık darbeden doğar; büyü çemberi, düz renk elips yok. Alanlar sunucunun vurduğu alandır ve her yakınlıkta, gece ve karda okunur.
//   • Üç katman, katman başına bir çizim çağrısı (worldfx.js → FxGfx): alt = yer izleri (birimlerin altında), orta = komutanın hemen arkası (alev sütunu,
//     merkez parlaması, duman), üst = önden geçen alev, toz, taş. Yetenek kullanan komutanın gövdesinde üst katman incelir: hareketi hep okunur.
//   • Sahneler zamanın işlevidir: her karede kliplerden yeniden kurulur, parçacık listesi yoktur. Olaylar sabit havuzda durur, karede nesne üretilmez.
// Çağıran: scene/combat.js (kit). Dokular maç başladıktan sonra arka planda iner; gelene kadar yalnız tehlike sınırı düz çizgiyle görünür.
import { store, IS_MOBILE } from '../store.js';
import { SlotPool, FxGfx, FxDoku, FX } from '../worldfx.js';
import { TH2 } from '../iso.js';
import { LX, LY } from '../fp/coords.js';
import { COLORS, DOOM_STEP } from '../fp/ability_contract.js';
import { WORLD_SCALE } from './base.js';

const MX = LX * WORLD_SCALE, MY = LY * WORLD_SCALE;      // yerde 1 m = MX yatay, MY dikey piksel; havada 1 m yukarı = MY
const TAU = Math.PI * 2;
const BEYAZ = 0xffffff, SICAK = 0xffa04c, SIMSEK = 0xa9ccff, KURUM = 0x9c8a7a, KIZIL = 0xe0200c, KIZGIN = 0xff3a1c;       // KIZIL: tehlike alanı, KIZGIN: tehlike sınırı
const calm = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
const SHOUT = { warcry: 'Aslan Narası!', shieldwall: 'Kalkan Duvarı!', quake: 'Yer Sarsan Darbe!', rally: 'Hücum!', breach: 'Yarma!', spear: 'Gök Mızrağı!', banner: 'Sancak Dikildi!', doom: 'Kıyamet Darbesi!' };
const KALKAN_EN = 0.62;                                   // yan yana duran kalkanların arası (m)
const TAKIM_EN = 28;                                      // kalkan ve parıltı en çok bu kadar askerde

const abCfg = (id) => store.config?.heroAbilities?.commander?.[id];
const rnd = (seed, i) => { const v = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453; return v - Math.floor(v); };
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (p) => 1 - (1 - p) * (1 - p);
const yumusak = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Girişi in sn'de açılır, son out sn'de söner */
const zarf = (t, dur, gir, cik) => clamp01(t / gir) * clamp01((dur - t) / cik);
const renkler = new Map();
const sayi = (c) => { let v = renkler.get(c); if (v === undefined) renkler.set(c, (v = parseInt(c.slice(1), 16) || BEYAZ)); return v; };

/** Koyu takım renkleri yerde kaybolmasın: rengin ışığı */
const aciklar = new Map();
const acik = (c) => { let v = aciklar.get(c); if (v === undefined) { const k = (h) => Math.round((c >> h & 255) * 0.72 + 255 * 0.28); aciklar.set(c, (v = k(16) << 16 | k(8) << 8 | k(0))); } return v; };

export function hostileTo(ownerId) {
  if (ownerId === store.myPlayerId) return false;
  const t = store.players?.[store.myPlayerId]?.teamId;
  return !t || store.players?.[ownerId]?.teamId !== t;
}

/** Hattın metre uzayındaki yönü (olaydaki fx, fy mantıksal birim vektördür) */
const dir = { x: 0, y: 0 };
function metreDir(fx, fy) {
  const x = (fx || 0) / LX, y = (fy || 0) / LY, l = Math.sqrt(x * x + y * y);
  dir.x = l ? x / l : 0; dir.y = l ? y / l : 1;
  return dir;
}

/** Çevre boyunca i. açı: arkadan (ekranda yukarıdan) öne doğru, sağ-sol sırayla. Öndeki arkadakinin üstüne çizilir */
const sirali = (i, n) => -Math.PI / 2 + (i & 1 ? 1 : -1) * ((i + 1) >> 1) / n * TAU;

export class YetenekFx {
  constructor(scene) {
    this.scene = scene;
    this.doku = new FxDoku(scene, MX, IS_MOBILE);
    this.alt = new FxGfx(scene, 80.5, this.doku);         // birim gölgesinin (82) ve yapıların altında
    this.ust = new FxGfx(scene, 4890, this.doku);         // birimlerin ve gece perdesinin (4882) üstünde, oyun içi arayüzün (4990) altında
    this.orta = new FxGfx(scene, 1000, this.doku);        // derinliği her karede komutanın hemen altına iner (_komutanlar)
    this.kahramanlar = new SlotPool(4, () => ({ id: 0, x: 0, y: 0, t: 0, dur: 0 }));      // yetenek kullanan komutanlar
    this.casts = new SlotPool(12, () => ({ unitId: 0, ab: '', foe: false, x: 0, y: 0, mx: 0, my: 0, r: 0, l: 0, w: 0, seed: 0, t: 0, dur: 0, out: 0 }));   // hazırlık; out > 0: sönüyor
    this.darbeler = new SlotPool(8, () => ({ x: 0, y: 0, r0: 0, r1: 0, r2: 0, n: 0, wave: 0, seed: 0, t: 0, dur: 0, k: 1 }));    // yer darbesi: n dalga; k: üstüne yenisi binen iz soluklaşır
    this.hatlar = new SlotPool(8, () => ({ spear: false, x: 0, y: 0, tx: 0, ty: 0, r: 0, w: 0, seed: 0, t: 0, dur: 0 }));        // mızrak ya da yarma
    this.nefesler = new SlotPool(12, () => ({ tur: 0, x: 0, y: 0, r: 0, seed: 0, t: 0, dur: 0, renk: 0 }));                      // yerde koşan hava dalgası: 0 nara, 1 boru, 2 sancak, 3 fetih
    this.takimlar = new SlotPool(8, () => ({ kalkan: false, x: 0, y: 0, r: 0, n: 0, ids: new Int32Array(TAKIM_EN), seed: 0, t: 0, dur: 0 }));   // etkilenen askerler
    this.isaretler = new SlotPool(6, () => ({ x: 0, y: 0, renk: 0, seed: 0, t: 0, dur: 0 }));                                   // borunun hedefi
    this.sancak = { x: 0, y: 0, t: 9 };                   // yeni dikilen sancağın iniş anı
    this.kalem = new NisanKalemi(this);
    this.view = null; this.bol = 1; this.yakin = 1; this.kucuk = true; this.ot = BEYAZ; this.gece = 0; this.kar = 0; this.now = 0;
  }

  birak() { this.doku.birak(); }                          // katmanları sahne kendisi yok eder

  silKare() { this.alt.clear(); this.orta.clear(); this.ust.clear(); }

  temizle() {
    for (const p of [this.casts, this.darbeler, this.hatlar, this.nefesler, this.takimlar, this.isaretler, this.kahramanlar]) p.clear();
    this.sancak.t = 9;
    this.silKare();
  }

  _sars(ms, guc) { this.scene.cameras.main.shake(ms, calm?.matches ? guc / 3 : guc); }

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
    if (!this._gorunur(x, y) && !(ab === 'spear' && this._gorunur(ev.tx * WORLD_SCALE, ev.ty * WORLD_SCALE))) return true;
    this._komutan(ev.unitId, x, y, ab === 'doom' ? 3.2 : 2.2);
    if (ab !== 'doom') this._bagir(ev.unitId, x, y, SHOUT[ab], foe ? '#ffb4a2' : '#fde68a');      // ultinin adı hazırlıkta çıktı
    const seed = this._tohum(ev.unitId);
    switch (ab) {
      case 'warcry':
        this._nefes(0, x, y, ev.r * WORLD_SCALE / MX, 2.6);
        this._takim(false, ev.ownerId, x, y, ev.r * WORLD_SCALE, 1.1);
        scene._playSfxThrottled('warcry', 600);
        break;
      case 'shieldwall':
        if (!scene._fxKit.koruma.duvar) this._takim(true, ev.ownerId, x, y, ev.r * WORLD_SCALE, 2.3);
        scene._playSfxThrottled('shield', 400);
        break;
      case 'quake':
        this._darbe(x, y, 1, ev.r / LX, 0, 0, 4, seed);
        this._sars(110, 0.002);
        scene._playSfxThrottled('crumble', 400);
        break;
      case 'rally':
        this._nefes(1, x, y, ev.r * WORLD_SCALE / MX, 2);
        this._takim(false, ev.ownerId, x, y, ev.r * WORLD_SCALE, 1);
        if (Number.isFinite(ev.tx)) {
          const s = this.isaretler.take();
          s.x = ev.tx * WORLD_SCALE; s.y = ev.ty * WORLD_SCALE; s.renk = sayi(store.players?.[ev.ownerId]?.color || '#fcd34d'); s.seed = seed; s.t = 0; s.dur = 2.2;
        }
        scene._playSfxThrottled('horn', 400);
        break;
      case 'breach': {
        const c = abCfg('breach'), d = metreDir(ev.fx, ev.fy), l = c?.rangeM || 13;
        this._hat(false, x, y, x + d.x * l * MX, y + d.y * l * MY, 0, (c?.width || 22) * WORLD_SCALE / MX, 3.6);
        scene._playSfxThrottled('attack', 350);
        break;
      }
      case 'spear':
        this._hat(true, x, y, ev.tx * WORLD_SCALE, ev.ty * WORLD_SCALE, ev.rm || 2.6, 0, 3.4);
        this._sars(80, 0.0014);
        scene._playSfxThrottled('spear', 200);
        break;
      case 'banner':
        this.sancak.x = x; this.sancak.y = y; this.sancak.t = 0;
        this._nefes(2, x, y, ev.rm || 5, 1.2);
        scene._playSfxThrottled('banner', 400);
        break;
      case 'doom':
        this._darbe(x, y, 3, ev.rm?.[0] || 3.5, ev.rm?.[1] || 7, ev.rm?.[2] || 10, 8, seed);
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

  _komutanlar(dt) {
    const p = this.kahramanlar, D = this.darbeler;
    let y = Infinity;
    this.ust.kahSil(); this.alt.kahSil();
    if (p.count) for (let i = 0; i < p.cap; i++) {
      const s = p.items[i];
      if (!s.live) continue;
      s.t += dt;
      if (s.t >= s.dur) { p.drop(s); continue; }
      const u = this.scene.unitSprites.get(s.id), h = u?.h || 100;
      if (u) { s.x = u.curX; s.y = u.curY; }
      this.ust.kahAc(i, s.x, s.y - h * 0.46, h * 0.56, 0.9 * clamp01((s.dur - s.t) / 0.5));
      if (s.y < y) y = s.y;
    }
    if (D.count) for (let i = 0; i < D.cap; i++) if (D.items[i].live && D.items[i].y < y) y = D.items[i].y;
    const d = 1000 + (y - 3) / TH2 * 10 + 3;               // birimlerin derinlik ölçüsü (scene.js), üç piksel arkada
    if (y < Infinity && Math.abs(d - this.orta.depth) > 0.01) this.orta.setDepth(d);
  }

  /** Vuruş geldi ya da kesildi: birimin sınırı söner */
  _castBitir(unitId, ab) {
    const p = this.casts;
    if (p.count) for (let i = 0; i < p.cap; i++) { const s = p.items[i]; if (s.live && !s.out && s.unitId === unitId && s.ab === ab) s.out = 0.001; }
  }

  _darbe(x, y, n, r0, r1, r2, dur, seed) {
    const s = this.darbeler.take();
    s.x = x; s.y = y; s.n = n; s.r0 = r0; s.r1 = r1; s.r2 = r2; s.wave = 0; s.seed = seed; s.t = 0; s.dur = dur; s.k = 1;
  }

  _hat(spear, x, y, tx, ty, r, w, dur) {
    const s = this.hatlar.take();
    s.spear = spear; s.x = x; s.y = y; s.tx = tx; s.ty = ty; s.r = r; s.w = w; s.seed = (x * 0.17 + ty * 0.31) % 89; s.t = 0; s.dur = dur;
  }

  /** tur: 0 nara, 1 boru, 2 sancak, 3 fetih; r metre */
  _nefes(tur, x, y, r, dur, renk = 0) {
    const s = this.nefesler.take();
    s.tur = tur; s.x = x; s.y = y; s.r = r; s.seed = (x * 0.13 + y * 0.29) % 83; s.t = 0; s.dur = dur; s.renk = renk;
  }

  fetih(x, y) { this._nefes(3, x, y, 6.2, 2); }

  /** Sesi duyan ya da duvara giren askerler (sunucunun ölçüsüyle: düz uzaklık) */
  _takim(kalkan, ownerId, x, y, r, dur) {
    const s = this.takimlar.take(), t = store.players?.[ownerId]?.teamId;
    s.kalkan = kalkan; s.x = x; s.y = y; s.r = r; s.n = 0; s.seed = (x * 0.11 + y * 0.23) % 79; s.t = 0; s.dur = dur;
    for (const u of this.scene.unitSprites.values()) {
      if (s.n >= TAKIM_EN) break;
      if ((u.ownerId !== ownerId && (!t || store.players?.[u.ownerId]?.teamId !== t)) || (u.curX - x) * (u.curX - x) + (u.curY - y) * (u.curY - y) > r * r) continue;
      s.ids[s.n++] = u.id;
    }
  }

  // ================================================================ kare

  ciz(dt) {
    const scene = this.scene, cam = scene.cameras.main, v = this.view = cam.worldView, D = this.doku;
    this.now = scene.time.now * 0.001;
    this.sancak.t += dt;
    this.kucuk = cam.zoom >= (IS_MOBILE ? 0.2 : 0.14);
    this.yakin = Math.min(2.4, Math.max(1, 0.42 / cam.zoom));                                                                // uzakta alev, sancak ve taş ekranda en az okunur boyda kalır
    this.cizgi = Math.max(1, 0.5 / cam.zoom);                                                                                // sınır şeridinin kalınlık çarpanı
    this._isikAl(cam);
    this._yogunluk();
    this._komutanlar(dt);
    const x0 = v.x - 90, x1 = v.right + 90, y0 = v.y - 90, y1 = v.bottom + 90, tum = D.hazir;
    const disi = (s, r) => s.x + r * MX < x0 || s.x - r * MX > x1 || s.y + r * MY < y0 || s.y - (r + 4) * MY > y1;

    if (this.darbeler.count) {
      this._izleriDuzenle(dt);
      for (let i = 0; i < this.darbeler.cap; i++) {
        const s = this.darbeler.items[i];
        if (!s.live) continue;
        s.t += dt;
        if (s.t >= s.dur) { this.darbeler.drop(s); continue; }
        if (tum && !disi(s, this._yari(s, s.n - 1) * 1.3)) this._darbeCiz(s);
      }
    }
    if (this.nefesler.count) for (let i = 0; i < this.nefesler.cap; i++) {
      const s = this.nefesler.items[i];
      if (!s.live) continue;
      s.t += dt;
      if (s.t >= s.dur) this.nefesler.drop(s); else if (tum && !disi(s, s.r)) this._nefesCiz(s);
    }
    if (store.mode === 'playing') this._sancaklar(x0, x1, y0, y1, tum);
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
      if (!disi(s, s.l + s.r)) { if (tum) this._castCiz(s); else this._yedekSinir(s); }
    }
    if (this.hatlar.count) for (let i = 0; i < this.hatlar.cap; i++) {
      const s = this.hatlar.items[i];
      if (!s.live) continue;
      s.t += dt;
      if (s.t >= s.dur) this.hatlar.drop(s); else if (tum) { if (s.spear) this._mizrakCiz(s); else this._yarmaCiz(s); }
    }
    if (this.takimlar.count) for (let i = 0; i < this.takimlar.cap; i++) {
      const s = this.takimlar.items[i];
      if (!s.live) continue;
      s.t += dt;
      if (s.t >= s.dur) this.takimlar.drop(s); else if (tum) { if (s.kalkan) this._duvarCiz(s); else this._pariltiCiz(s); }
    }
    if (this.isaretler.count) for (let i = 0; i < this.isaretler.cap; i++) {
      const s = this.isaretler.items[i];
      if (!s.live) continue;
      s.t += dt;
      if (s.t >= s.dur) this.isaretler.drop(s); else if (tum) this._isaretCiz(s);
    }
  }

  /** Katmanların aldığı ışık: alt katmanı gece haritası (daynight.js, derinlik 4880) zaten karartır, üstteki kendi çarpanını taşır */
  _isikAl(cam) {
    const dn = this.scene.dayNight, m = dn?.spriteMul, A = this.alt.ortam, U = this.ust.ortam, kar = clamp01(this.scene._winterFactorVisual || 0);
    const n = this.gece = dn?.night || 0, c = dn?.lm?.visible ? dn._overlayColor(dn.nightTileW ?? 1) : BEYAZ, k = 1 + 0.22 * n;               // kalkan toz ay ışığını alır
    A[0] = m ? m[0] : 1; A[1] = m ? m[1] : 1; A[2] = m ? m[2] : 1;
    const O = this.orta.ortam; O[0] = A[0]; O[1] = A[1]; O[2] = A[2]; O[3] = kar;
    U[0] = A[0] * (c >> 16 & 255) / 255 * k; U[1] = A[1] * (c >> 8 & 255) / 255 * k; U[2] = A[2] * (c & 255) / 255 * k;
    this.kar = A[3] = U[3] = kar;
    this.ot = store.season === 'summer' ? 0xfff0b4 : store.season === 'autumn' || store.season === 'fall' ? 0xffdc9c : BEYAZ;      // ezik otun tonu zemininkine uyar
    // Işık koyu zeminde toplanır, açık zeminde (kar, yaz otu) kendi rengiyle örter
    this.alt.isik[0] = this.orta.isik[0] = this.ust.isik[0] = 0.6 + 0.32 * kar * (1 - 0.6 * n) - 0.22 * n * (1 - kar);
    this.alt.isik[1] = this.orta.isik[1] = this.ust.isik[1] = this.now % 1000;
  }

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
    if (c === this.doku.klip.tas) asinma = 1; else if (bicim === FX.TOZ) asinma += 0.05 + 0.26 * p * p;       // toz dağılırken yer yer yırtılır
    g.renk(renk, a).ayar(bicim, isi, asinma).klip(c, p * (c.n - 1), x, y, s, sy, ayna);
  }

  /** Klibin f0..f1 karesi arası: başta açılır, sonda söner. don: eğim (radyan) */
  _ara(g, c, t, dur, f0, f1, x, y, s, a, bicim, isi, ayna, sy, don) {
    if (t < 0 || t >= dur) return;
    const p = t / dur;
    a *= Math.min(1, p * 9) * Math.min(1, (1 - p) * (bicim === FX.ATES ? 2.1 : 3.4));
    if (a > 0.004) g.renk(BEYAZ, a).ayar(bicim, bicim === FX.ATES ? isi * (1.16 - 0.68 * p) : isi, bicim === FX.TOZ ? 0.05 + 0.22 * p * p : 0).klip(c, f0 + (f1 - f0) * p, x, y, s, sy, ayna, don);
  }

  /** Yere düşen yumuşak ışık (r metre) */
  _leke(g, x, y, r, renk, a) { if (a > 0.004) g.renk(renk, a).ayar(FX.LEKE).elips(x, y, r * MX, r * MY); }

  /**
   * Yere kazınmış sınır: şerit çevre boyunca döşenir. Dış kenarı r'dir (gerçek alan); kalınlığı ve parlaklığı düzensizdir.
   * rx, ry piksel; w: kalınlık (m); toprak 0..1; isi: içindeki korun parlaklığı; ac 0..1: parça parça belirir
   */
  _halka(g, x, y, rx, ry, w, renk, a, toprak, isi, seed, ac = 1) {
    const K = this.doku.klip, c = K.sinir, d = K.sinir_isik, r = rx / MX, doseme = Math.max(1, Math.round(TAU * r / (c.fw / c.fh * w))), bol = 2 * Math.ceil(Math.max(6, Math.min(96, 18 + r * 7) / doseme) / 2), n = doseme * bol;
    g.ayar(FX.SINIR, isi, 0, toprak);
    let ax = 0, ay = 0, bx = 0, by = 0, a0 = 0;
    for (let i = 0; i <= n; i++) {
      const b = i / n * TAU, C = Math.cos(b), S = Math.sin(b), h = Math.sin(b * 3 + seed) * 0.5 + Math.sin(b * 7 + seed * 2.3) * 0.32 + Math.sin(b * 13 + seed * 1.1) * 0.18;
      const en = w * (1 + 0.35 * h) / r, dis = 1 + 0.42 * en, ic = dis - en, al = a * (0.82 + 0.26 * Math.sin(b * 5 + seed * 1.7)) * (ac >= 1 ? 1 : yumusak(0, 0.35, ac * 1.35 - 0.5 - 0.5 * h));
      const px = x + C * rx * dis, py = y + S * ry * dis, qx = x + C * rx * ic, qy = y + S * ry * ic;
      if (i && (a0 > 0.004 || al > 0.004)) {
        // Dokunun inceldiği yer boş kalmasın: ikinci kat yarım döşeme kayık ve ters
        const k = (i - 1) % bol, m = (i - 1 + bol / 2) % bol;
        g.renk(renk, a0, al).serit(c, d, k / bol, (k + 1) / bol, ax, ay, px, py, qx, qy, bx, by);
        g.renk(renk, a0 * 0.8, al * 0.8).serit(c, d, m / bol, (m + 1) / bol, bx, by, qx, qy, px, py, ax, ay);
      }
      ax = px; ay = py; bx = qx; by = qy; a0 = al;
    }
  }

  /** Aynı izin doğrusu: iki uç arasında, w metre kalın */
  _cizgi(g, x0, y0, x1, y1, w, renk, a, a1, toprak, isi, seed) {
    const K = this.doku.klip, c = K.sinir, d = K.sinir_isik, mx = (x1 - x0) / MX, my = (y1 - y0) / MY, l = Math.sqrt(mx * mx + my * my);
    if (l < 0.05) return;
    const nx = -my / l * w * 0.5 * MX, ny = mx / l * w * 0.5 * MY, L = c.fw / c.fh * w, bas = rnd(seed, 3) * 0.9, n = Math.max(1, Math.ceil(l / Math.min(L, 2.2)));
    g.ayar(FX.SINIR, isi, 0, toprak);
    for (let kat = 0; kat < 2; kat++) for (let i = 0; i < n; i++) {
      const p = i / n, q = (i + 1) / n, u = (bas + kat * 0.47 + p * l / L) % 1, k = 0.8 + 0.4 * rnd(seed, i), k1 = 0.8 + 0.4 * rnd(seed, i + 1), u1 = Math.min(1, u + l / n / L);
      const ax = x0 + (x1 - x0) * p, ay = y0 + (y1 - y0) * p, bx = x0 + (x1 - x0) * q, by = y0 + (y1 - y0) * q;
      g.renk(renk, a + (a1 - a) * p, a + (a1 - a) * q).serit(c, d, u, u1, ax + nx * k, ay + ny * k, bx + nx * k1, by + ny * k1, bx - nx * k1, by - ny * k1, ax - nx * k, ay - ny * k);
    }
  }

  /** Düşman sınırından içeri uzanan tırnak izleri: renk seçilmese de tehlike biçiminden tanınır */
  _tirnak(g, x, y, r, w, renk, a, isi, seed) {
    const n = Math.round(7 + r * 1.7), boy = Math.min(2.2, 0.5 + r * 0.17) * Math.min(1.6, this.cizgi);
    for (let i = 0; i < n; i++) {
      const b = (i + rnd(seed, i) * 0.9) / n * TAU, l = boy * (0.35 + 1.1 * rnd(seed, i + 40)), e = r - l, b1 = b + (rnd(seed, i + 80) - 0.5) * 1.3 * l / r;
      this._cizgi(g, x + Math.cos(b) * r * MX, y + Math.sin(b) * r * MY, x + Math.cos(b1) * e * MX, y + Math.sin(b1) * e * MY, w * (0.7 + 0.6 * rnd(seed, i + 60)), renk, a, 0, 1, isi, seed + i);
    }
  }

  /** Çevre boyunca toz bulutları; yay: dalga cephesinin yeri (m) */
  _tozlar(g, x, y, yay, n, t, dur, boy, a, seed, isi = 0) {
    const c = this.doku.klip.toz_puf;
    if (t < 0 || t >= dur) return;
    for (let i = 0; i < n; i++) {
      const b = sirali(i, n) + (rnd(seed, i) - 0.5) * 0.5, m = yay * (0.9 + 0.16 * rnd(seed, i + 20)), g0 = rnd(seed, i + 50) * dur * 0.22;
      this._ara(g, c, t - g0, dur - g0, 3 * rnd(seed, i + 81), 10.5, x + Math.cos(b) * m * MX, y + Math.sin(b) * m * MY, boy * (0.6 + 0.8 * rnd(seed, i + 70)), a, FX.TOZ, isi, (i & 2) > 0, 1, (rnd(seed, i + 91) - 0.5) * 1.3);
    }
  }

  /** Doku gelmeden: rakibin tehlike sınırı düz çizgiyle görünür (oyun bilgisi beklemez) */
  _yedekSinir(s) {
    const g = this.scene._fxKit?.g, inv = Math.max(1, Math.min(4, 0.8 / this.scene.cameras.main.zoom));
    if (!g) return;
    g.lineStyle(2.4 * inv, s.foe ? COLORS.foe : COLORS.gold, s.foe ? 0.9 : 0.5);
    const ex = s.x + s.mx * s.l * MX, ey = s.y + s.my * s.l * MY, ox = -s.my * s.w * MX, oy = s.mx * s.w * MY;
    if (s.l) g.lineBetween(s.x + ox, s.y + oy, ex + ox, ey + oy).lineBetween(s.x - ox, s.y - oy, ex - ox, ey - oy);
    if (s.r) g.strokeEllipse(ex, ey, s.r * MX * 2, s.r * MY * 2);
  }

  // ================================================================ hazırlık

  _castCiz(s) {
    const { alt, orta, ust } = this, K = this.doku.klip, foe = s.foe, p = clamp01(s.t / s.dur), sol = s.out ? 1 - s.out / 0.16 : 1;
    const renk = foe ? KIZGIN : SICAK, w = (foe ? 1.3 : 1.1) * this.cizgi, a = sol * (foe ? Math.min(1, 0.5 + s.t / 0.1) : Math.min(1, s.t / 0.12));
    const nabiz = 0.85 + 0.15 * Math.sin(this.now * 14), isi = foe ? 1.5 * nabiz : 0.75 + 0.5 * p;
    if (s.l) { this._castHat(s, p, a, w, renk, isi); return; }
    const rx = s.r * MX, ry = s.r * MY;
    if (foe) {
      alt.renk(KIZIL, a * 0.62).ayar(FX.ALAN, 0, 0, p).elips(s.x, s.y, rx, ry, s.seed);
      // Süre yerden okunur: korlu çatlak ortadan sınıra yürür, vardığı an vurur
      if (s.ab !== 'doom') alt.renk(0xff9a80, a * 0.95).ayar(FX.CATLAK, 0.9, 0, 0.12 + 0.9 * p).yarik(s.x, s.y, rx, ry, s.seed % 2 < 1 ? 1 : -1, s.seed % 4 < 2 ? 1 : -1);
    }
    this._halka(alt, s.x, s.y, rx, ry, w, renk, a * (foe ? 1 : 0.9), 1, isi, s.seed, foe ? 1 : clamp01(p * 1.8 + 0.25));
    if (foe) {
      this._tirnak(alt, s.x, s.y, s.r, 0.62 * this.cizgi, renk, a, isi * 0.8, s.seed);
      this._halka(ust, s.x, s.y, rx, ry, w, renk, a * (0.30 + 0.35 * this.gece + 0.25 * this.kar), 0, isi, s.seed);         // birliklerin üstünden de seçilsin
    }
    if (s.ab === 'doom') {
      const R = abCfg('doom')?.radiiM;
      if (R && this.kucuk) for (let i = 0; i < R.length - 1; i++) this._halka(alt, s.x, s.y, R[i] * MX, R[i] * MY, w * 0.6, renk, a * 0.6, 0.9, isi * 0.45, s.seed + i + 1, foe ? 1 : p * 2);
      // Yer ortadan ısınır ve çatlamaya başlar, taşlar titrer, çevreden toz emilir
      const h = p * p;
      alt.kahAc(this.casts.items.indexOf(s) & 3, s.x, s.y + 4, 74, 0.92 * sol);         // yarık atın ayağının dibinde parlamaz, kolları dışarıda açılır
      alt.renk(BEYAZ, a * Math.min(1, p * 2.4)).ayar(FX.CATLAK, 0.25 + 1.05 * h, 0, 0.10 + (foe ? 0.92 : 0.38) * p).yarik(s.x, s.y, rx, ry, s.seed % 2 < 1 ? 1 : -1, s.seed % 4 < 2 ? 1 : -1);
      this._leke(orta, s.x, s.y, 2 + 5 * p, SICAK, a * (0.10 + 0.34 * h) * nabiz);
      this._leke(ust, s.x, s.y, 2 + 5 * p, SICAK, a * 0.12 * h * nabiz);
      const n = this._adet(10);
      for (let i = 0; i < n; i++) {
        const q = (s.t * 1.5 + rnd(s.seed, i)) % 1, b = sirali(i, n) + rnd(s.seed, i + 9) * 0.5, m = s.r * (0.25 + 0.7 * (1 - q)) * (0.6 + 0.4 * rnd(s.seed, i + 30));
        ust.renk(BEYAZ, a * 0.42 * p * Math.sin(q * Math.PI)).ayar(FX.TOZ, h * 0.5 * (1 - m / s.r)).klip(K.toz_puf, q * 6, s.x + Math.cos(b) * m * MX, s.y + Math.sin(b) * m * MY, 0.8 + 0.6 * q);
      }
      for (let i = 0; i < 4; i++) {
        const q = (s.t * 1.15 + i * 0.27) % 1, b = -Math.PI / 2 + (rnd(s.seed, i + Math.floor(s.t * 1.15 + i * 0.27) * 7) - 0.5) * 3.8, m = 1.7 + 2.2 * rnd(s.seed, i + 3);      // kor yanlardan ve arkadan yükselir
        this._kl(orta, K.kor, q, 1, s.x + Math.cos(b) * m * MX, s.y + Math.sin(b) * m * MY, (0.7 + 0.7 * p) * this.yakin, a * p, FX.ISIK);
      }
      return;
    }
    // Kısa hazırlık: yakındaki toz komutana doğru toplanır
    const n = this._adet(7);
    for (let i = 0; i < n; i++) {
      const b = sirali(i, n) + rnd(s.seed, i) * 0.6, m = s.r * (0.75 - 0.5 * p) * (0.7 + 0.5 * rnd(s.seed, i + 8));
      ust.renk(BEYAZ, a * 0.4 * Math.sin(p * Math.PI)).ayar(FX.TOZ).klip(K.toz_puf, p * 6, s.x + Math.cos(b) * m * MX, s.y + Math.sin(b) * m * MY, 0.8 + 0.3 * p);
    }
    if (s.ab === 'quake') this._leke(orta, s.x, s.y, 1.6 + p, SICAK, a * 0.3 * p);
  }

  /** Mızrağın hattı: her yana w metre, ucunda patlama alanı */
  _castHat(s, p, a, w, renk, isi) {
    const { alt, ust } = this, ex = s.x + s.mx * s.l * MX, ey = s.y + s.my * s.l * MY, ox = -s.my * s.w * MX, oy = s.mx * s.w * MY, k = s.foe ? 1 : 0.7;
    const kes = s.r > s.w ? 1 - Math.sqrt(s.r * s.r - s.w * s.w) / s.l : 1, fx = s.x + (ex - s.x) * kes, fy = s.y + (ey - s.y) * kes;       // kenar izi patlama sınırında biter
    alt.renk(s.foe ? KIZIL : renk, a * (s.foe ? 0.68 : 0.16)).ayar(FX.HAT, 0, 0, p).alan(s.x + ox, s.y + oy, ex + ox, ey + oy, ex - ox, ey - oy, s.x - ox, s.y - oy);
    for (let o = -1; o <= 1; o += 2) this._cizgi(alt, s.x + ox * o, s.y + oy * o, fx + ox * o, fy + oy * o, w * 0.75, renk, a * k * 0.6, a * k, 0.85, isi, s.seed + o);
    if (!s.r) return;
    const rx = s.r * MX, ry = s.r * MY;
    if (s.foe) alt.renk(KIZIL, a * 0.62).ayar(FX.ALAN, 0, 0, p).elips(ex, ey, rx, ry, s.seed);
    this._halka(alt, ex, ey, rx, ry, w * 0.8, renk, a * k, 0.85, isi, s.seed);
    if (!s.foe) return;
    this._tirnak(alt, ex, ey, s.r, 0.5 * this.cizgi, renk, a, isi * 0.8, s.seed);
    this._halka(ust, ex, ey, rx, ry, w * 0.7, renk, a * (0.34 + 0.3 * this.gece + 0.2 * this.kar), 0, isi, s.seed);
    for (let o = -1; o <= 1; o += 2) this._cizgi(ust, s.x + ox * o, s.y + oy * o, fx + ox * o, fy + oy * o, w * 0.7, renk, a * 0.3, a * 0.45, 0, isi, s.seed + o);
  }

  // ================================================================ Yer Sarsan Darbe, Kıyamet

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

  _darbeCiz(s) {
    const { alt, orta, ust } = this, K = this.doku.klip, son = this._yari(s, s.n - 1), ulti = s.n > 1, X = s.x, Y = s.y, k = s.k, seed = s.seed;
    const ax = seed % 2 < 1 ? 1 : -1, ay = seed % 4 < 2 ? 1 : -1, bitis = 1 - clamp01((s.t - s.dur + 1.6) / 1.6), sogu = ulti ? 6.2 : 2.6;
    // Açılan yarık: her dalga bir öncekinin ucundan sürer
    let ac = 0;
    for (let i = 0; i < s.n; i++) {
      const t = s.t - i * DOOM_STEP;
      if (t < 0) break;
      const r = this._yari(s, i), once = i ? this._yari(s, i - 1) : 0;
      ac = (once + (r - once) * ease(clamp01(t / 0.16))) / son;
      if (s.wave <= i) { s.wave = i + 1; if (ulti && this._gorunur(X, Y)) this._sars(170, 0.0042 - i * 0.0011); }
    }
    // Yer: ezik ot, yanık toprak, yarık
    const yan = K.yanik, izA = Math.min(1, s.t / 0.12) * bitis * k;
    if (!this.kar) alt.renk(this.ot, izA * 0.5).ayar(FX.ESYA).klip(K.ezik, seed % 2 < 1 ? 0 : 1, X, Y, son * 1.06 / K.ezik.r);
    alt.renk(BEYAZ, izA * 0.85).ayar(FX.ESYA).klip(yan, seed % 3 < 1.5 ? 0 : 1, X, Y, (ulti ? son * 0.62 : son * 0.74) / yan.r, 1, ax > 0);
    if (ulti) for (let i = 0; i < 6; i++) {
      const b = (i + rnd(seed, i)) / 6 * TAU, m = son * (0.52 + 0.26 * rnd(seed, i + 6));
      alt.renk(BEYAZ, izA * 0.7 * clamp01((s.t - m / son * 0.4) * 8)).ayar(FX.ESYA).klip(yan, i & 1, X + Math.cos(b) * m * MX, Y + Math.sin(b) * m * MY, (1.6 + 1.2 * rnd(seed, i + 12)) / yan.r, 1, (i & 2) > 0);
    }
    const sic = clamp01(1 - s.t / sogu), isi = s.t < 0.35 ? 2 - s.t * 2 : 1.3 * Math.pow(sic, ulti ? 1.15 : 1.5);
    alt.renk(BEYAZ, Math.min(1, 0.75 + 0.25 * sic) * bitis * k).ayar(FX.CATLAK, isi, 0, ac).yarik(X, Y, son * MX, son * MY, ax, ay);
    const korA = (0.32 + 0.5 * this.gece) * sic * Math.sqrt(k);
    if (korA > 0.02) ust.renk(BEYAZ, korA).ayar(FX.KOR, isi, 0, ac).yarik(X, Y, son * MX, son * MY, ax, ay);
    // Işık yere ve birliklere düşer
    const az = calm?.matches ? 0.45 : 1, titre = 0.9 + 0.1 * Math.sin(this.now * 31 + seed);
    if (sic > 0) this._leke(ust, X, Y, son * (ulti ? 1.15 : 1.35), COLORS.ember, (0.10 + 0.34 * Math.exp(-s.t * 2.2)) * sic * titre * k * az);
    if (s.t < 0.26) this._leke(orta, X, Y - 0.3 * MY, s.r0 * (ulti ? 1.5 : 1.1), 0xffd9a0, 0.75 * (1 - s.t / 0.26) * az);      // parlama komutanın arkasında: silueti önünde kalır

    const y = this.yakin, bol = this.bol;
    for (let i = 0; i < s.n; i++) {
      const t = s.t - i * DOOM_STEP, r = this._yari(s, i), sd = seed + i * 17;
      if (t < 0) break;
      const kk = 0.35 + 0.65 * k, tozD = 1.35 + i * 0.45, alevD = ulti ? 0.4 + i * 0.12 : 0.5;
      this._kl(ust, K.sok, t, 0.34 + i * 0.05, X, Y, r * 1.12 / K.sok.r, 0.62 * kk * az, FX.ISIK, 0, 0xfff0d8, i & 1);
      this._kl(ust, K.toz_halka, t - 0.05, tozD, X, Y, r * 1.02 / K.toz_halka.r, (0.85 - i * 0.1) * kk, FX.TOZ, 0.5 * Math.exp(-t * 4.5), KURUM, (i & 1) > 0, ulti ? 1.12 : 1);
      this._kl(ust, K.toz_halka, t - 0.12, tozD, X, Y, r * 0.88 / K.toz_halka.r, 0.32 * kk, FX.TOZ, 0.4 * Math.exp(-t * 4.5), KURUM, !(i & 1), 1.06);
      if (this.kucuk) {
        const q = Math.max(1, Math.round((ulti ? 3 + i : 3) * bol));
        for (let j = 0; j < q; j++) {
          const b = sirali(j, q) + rnd(sd, j + 7) * 1.4, m = Math.max(1.5, r * 0.5 * (0.4 + rnd(sd, j + 77)));
          this._kl(ust, K.tas, t - 0.02 * j, 0.95 + i * 0.1, X + Math.cos(b) * m * MX, Y + Math.sin(b) * m * MY, (ulti ? 1.35 + 0.25 * i : 1.05) * (0.8 + 0.5 * rnd(sd, j + 17)) * Math.min(1.4, y), 1, FX.ESYA, 0.7 * Math.exp(-t * 5), BEYAZ, (j & 1) > 0);
        }
      }
      this._kl(ust, K.alev_halka, t, alevD, X, Y, r * 0.98 / K.alev_halka.r, 0.95 * kk, FX.ATES, 1.2 - 0.75 * clamp01(t / alevD), BEYAZ, (i & 1) > 0, ulti ? 1.08 : 1);
      this._kl(ust, K.alev_halka, t - 0.06, alevD * 0.9, X, Y, r * 0.84 / K.alev_halka.r, (ulti ? 0.55 : 0.75) * kk, FX.ATES, 0.95 - 0.7 * clamp01(t / alevD), BEYAZ, !(i & 1), ulti ? 1.12 : 1.05);
      // Cephenin ardında kalan is: iki halkanın arası kararır, sıradaki halka onun önünde parlar
      const ds = Math.max(3, Math.round((ulti ? 5 + i * 2 : 4) * bol)), by = Math.min(1.7, y);
      for (let j = 0; j < ds; j++) {
        const b = sirali(j, ds) + (rnd(sd, j + 201) - 0.5) * 0.8, m = r * (0.42 + 0.3 * rnd(sd, j + 211));
        this._ara(ust, K.duman, t - 0.1 - 0.12 * rnd(sd, j + 221), 0.9 + 0.5 * rnd(sd, j + 231), 2.5, 13, X + Math.cos(b) * m * MX, Y + Math.sin(b) * m * MY, (ulti ? 0.85 + 0.2 * i : 0.6) * (0.75 + 0.5 * rnd(sd, j + 241)) * by, 0.7 * kk, FX.TOZ, 0.25 * Math.exp(-t * 4), (j & 1) > 0, 1, (rnd(sd, j + 251) - 0.5) * 0.8);
      }
      // Cephe: halkanın üstünde yalayan çok sayıda küçük dil. Boyları karışıktır, dışa yatar, çabuk soğuyup ise karışır
      const n = Math.max(8, Math.round((ulti ? 11 + i * 8 : 13) * bol)), boy = (ulti ? 0.8 + i * 0.16 : 0.66) * by;
      for (let j = 0; j < n; j++) {
        const b = sirali(j, n) + (rnd(sd, j) - 0.5) * 9 / n, ic = j % 4 === 3, m = r * (ic ? 0.5 + 0.2 * rnd(sd, j + 30) : 0.76 + 0.17 * rnd(sd, j + 30)), g0 = 0.05 * (m / r) + 0.08 * rnd(sd, j + 60), al = 0.4 + 0.32 * rnd(sd, j + 90) + i * 0.05, q = t - g0;
        if (q < 0 || q >= al) continue;
        const kb = rnd(sd, j + 120), mm = m * (0.74 + 0.26 * ease(clamp01(q / 0.16))), C = Math.cos(b);
        this._ara(ust, K.alev, q, al, 4.5 + 3 * rnd(sd, j + 41), 13.5, X + C * mm * MX, Y + Math.sin(b) * mm * MY, boy * (0.45 + 0.95 * kb * kb), kk, FX.ATES, 1.06, (j & 2) > 0, 1, C * 0.5 + (rnd(sd, j + 63) - 0.5) * 0.7);
      }
      if (this.kucuk) {
        this._tozlar(ust, X, Y, r * (0.86 + 0.1 * ease(clamp01(t / 0.4))), Math.round((ulti ? 7 + i * 3 : 7) * bol), t - 0.08, 1.5 + i * 0.3, (ulti ? 1.5 + i * 0.3 : 1.2), (ulti ? 0.45 : 0.55) * kk, sd, 0.5 * Math.exp(-t * 4));
      }
    }

    if (ulti) this._ultiSonrasi(s, X, Y, son, k, bitis, sic);
    else {
      for (let j = 0; j < 3; j++) this._ara(orta, K.duman, s.t - 0.18 - j * 0.22, 2.3, 2.5, 14, X + (rnd(seed, j) - 0.5) * 2 * MX, Y - 0.7 * MY + (j - 1) * 0.3 * MY, (0.95 + 0.35 * rnd(seed, j + 4)) * Math.min(1.4, y), 0.75 * k, FX.TOZ, 0.6 * Math.exp(-s.t * 2.4), (j & 1) > 0, 1.1, (rnd(seed, j + 9) - 0.5) * 0.5);
      this._ara(orta, K.kor, s.t - 0.04, 1.2, 1.5, 11.5, X, Y - 0.4 * MY, 1.9 * Math.min(1.5, y), 0.9 * k, FX.ISIK, 0, false, 1, 0);
      this._kl(ust, K.kor, s.t - 0.5, 1.4, X + 1.9 * MX * ax, Y + 0.4 * MY, 1.3 * Math.min(1.5, y), 0.7 * k, FX.ISIK, 0, BEYAZ, true);
    }
  }

  /** Kıyamet: ortada ateş sütunu, ardından üst üste yükselen duman, yarık boyunca kısa alevler ve kor */
  _ultiSonrasi(s, X, Y, son, k, bitis, sic) {
    const { orta, ust } = this, K = this.doku.klip, y = Math.min(1.7, this.yakin), seed = s.seed, t = s.t;
    // Yarıkta kalan ateşler: sönene dek yer yer tutuşur
    const n = Math.max(3, Math.round(9 * this.bol));
    if (t > 0.5 && sic > 0.12) for (let j = 0; j < n; j++) {
      const d = 0.9 + 0.5 * rnd(seed, j), f = t * 0.9 + rnd(seed, j + 5) * d, tur = Math.floor(f / d), q = f - tur * d;
      const b = sirali(j, n) + rnd(seed, j + tur * 13) * 0.7, m = son * (0.16 + 0.62 * rnd(seed, j * 3 + tur * 7));
      this._ara(ust, K.alev, q, d, 8, 14.5, X + Math.cos(b) * m * MX, Y + Math.sin(b) * m * MY, (0.4 + 0.45 * rnd(seed, j + tur)) * y, k * Math.min(1, sic * 1.8), FX.ATES, 1.25, (j & 1) > 0, 1.2, (rnd(seed, j + tur * 3) - 0.5) * 0.5);
    }
    // Duman sütunu: üst üste binen kümeler yükselir, altı ateşle aydınlanır
    const dn = Math.max(5, Math.round(9 * this.bol));
    for (let j = 0; j < dn; j++) {
      const g0 = 0.1 + j * 0.2, q = t - g0, d = 2.6 + 0.9 * rnd(seed, j + 31), yay = 1.5 * (1 - 0.5 * j / dn), b = rnd(seed, j) * TAU, yuk = j / dn * 0.7 * MY * y;
      this._ara(orta, K.duman, q, d, 2 + 2 * rnd(seed, j + 8), 14, X + Math.cos(b) * yay * MX, Y - 0.6 * MY + Math.sin(b) * yay * 0.6 * MY - yuk, (1.45 + 0.9 * rnd(seed, j + 14)) * Math.min(1.35, y), 0.95 * k, FX.TOZ, 0.75 * Math.exp(-q * 2.4) * (1 - j / dn), (j & 1) > 0, 1.1, (rnd(seed, j + 22) - 0.5) * 0.5);
    }
    // Ateş sütunu: komutanın arkasında, iki yanından taşarak yükselir
    if (t < 1.15) {
      for (let j = 0; j < 14; j++) {
        const h = j / 13, q = t - 0.01 - h * 0.2, d = 0.55 + 0.35 * rnd(seed, j + 47), yan = (rnd(seed, j + 44) - 0.5) * 3.8 * (1 - 0.6 * h);
        if (q < 0 || q >= d) continue;
        this._ara(orta, K.alev, q, d, 3 + 2 * rnd(seed, j + 48), 12.5, X + yan * MX, Y - (0.45 + h * 2.3 + 0.8 * ease(q / d)) * MY * y, (1.85 - 0.6 * h + 0.6 * rnd(seed, j + 49)) * y, 1, FX.ATES, 1.04, (j & 1) > 0, 1.1, yan * 0.14 + (rnd(seed, j + 50) - 0.5) * 0.4);
      }
      if (this.gece > 0.05) this._leke(ust, X, Y - 2 * MY * y, 2.8 * y, SICAK, 0.5 * this.gece * (1 - t / 1.15));        // orta katmanı gece perdesi karartır
    }
    const m = Math.max(3, Math.round(12 * this.bol));
    if (sic > 0.1) for (let j = 0; j < m; j++) {
      const d = 1.1 + 0.6 * rnd(seed, j + 21), f = t + rnd(seed, j + 25) * d * 0.4, tur = Math.floor(f / d), b = rnd(seed, j + tur * 5) * TAU, r = son * 0.85 * Math.sqrt(rnd(seed, j * 2 + tur * 11));
      if (t < 0.5 * r / son + 0.05) continue;                // dalga oraya varınca saçılır
      this._ara(ust, K.kor, f - tur * d, d, 2.5, 11.5, X + Math.cos(b) * r * MX, Y + Math.sin(b) * r * MY, (0.6 + 0.8 * rnd(seed, j + tur + 60)) * y, k * Math.min(1, sic * 1.6), FX.ISIK, 0, (j & 1) > 0, 1.15, 0);
    }
    if (bitis < 1) return;
    // Alanın üstünde alçak, dağınık is
    this._tozlar(ust, X, Y, son * 0.5, Math.round(6 * this.bol), t - 0.5, 3, 2.2, 0.24 * k, seed + 3, 0.5 * Math.exp(-t));
  }

  // ================================================================ Gök Mızrağı

  _mizrakCiz(s) {
    const { alt, ust } = this, K = this.doku.klip, X = s.tx, Y = s.ty, t = s.t, seed = s.seed, a = 1 - clamp01((t - s.dur + 0.8) / 0.8), y = Math.min(1.7, this.yakin), az = calm?.matches ? 0.45 : 1, ayna = seed % 2 < 1;
    const izA = Math.min(1, t / 0.08) * a;
    if (!this.kar) alt.renk(this.ot, izA * 0.5).ayar(FX.ESYA).klip(K.ezik, ayna ? 0 : 1, X, Y, s.r * 1.02 / K.ezik.r);
    alt.renk(BEYAZ, izA * 0.95).ayar(FX.ESYA).klip(K.yanik, ayna ? 1 : 0, X, Y, s.r * 0.72 / K.yanik.r, 1, ayna);
    // Mızrağın geçtiği hat: yerde toprak izi, havada kısa parlaklık
    const dx = X - s.x, dy = Y - s.y, w = abCfg('spear')?.widthM || 0.9;
    this._cizgi(alt, s.x, s.y, X, Y, 0.5 * this.cizgi, SIMSEK, 0, 0.7 * a, 0.8, 1.6 * Math.exp(-t * 3), seed);
    if (t < 0.28) {
      const q = 1 - t / 0.28, l = Math.sqrt(dx * dx / MX / MX + dy * dy / MY / MY) || 1, ox = -dy / MY / l * w * 0.5 * MX, oy = dx / MX / l * w * 0.5 * MY;
      for (let j = 0; j < 7; j++) this._leke(ust, s.x + dx * (j + 1) / 7, s.y + dy * (j + 1) / 7 - 30 * (1 - j / 7), 1.2 + j * 0.12, SIMSEK, 0.5 * q * q * (j + 2) / 8 * az);
      ust.renk(0xe8f1ff, 0, 0.8 * q * q).ayar(FX.DUZ).alan(s.x + ox * 0.1, s.y - 44 + oy * 0.1, X + ox * 0.5, Y - 14 + oy * 0.5, X - ox * 0.5, Y - 14 - oy * 0.5, s.x - ox * 0.1, s.y - 44 - oy * 0.1);
    }
    for (let j = 0; j < 6; j++) this._kl(ust, K.toz_puf, t - 0.02 * j, 0.9, s.x + dx * (j + 0.6) / 6.6, s.y + dy * (j + 0.6) / 6.6, 0.75 + 0.35 * rnd(seed, j), 0.42, FX.TOZ, 0, BEYAZ, (j & 1) > 0);
    // Şimşek: vuruşta iki kez çakar
    const cak = t < 0.42 ? 1 - t / 0.42 : 0;
    if (cak > 0) this._leke(ust, X, Y, s.r * 2.4, 0x7fb0ff, 0.62 * cak * (0.75 + 0.25 * Math.sin(t * 90)) * az);
    if (t < 0.18) this._leke(ust, X, Y - 10, s.r * 0.9, BEYAZ, 0.95 * (1 - t / 0.18) * az);
    this._kl(ust, K.toz_halka, t - 0.04, 1.25, X, Y, s.r * 1.02 / K.toz_halka.r, 0.9, FX.TOZ, 0, BEYAZ, ayna);
    this._kl(ust, K.simsek_yer, t, 0.55, X, Y, s.r / K.simsek_yer.r, 1, FX.ISIK, 0, BEYAZ, ayna);
    this._kl(ust, K.simsek_yer, t - 0.16, 0.5, X, Y, s.r * 0.8 / K.simsek_yer.r, 0.8, FX.ISIK, 0, BEYAZ, !ayna);
    this._kl(ust, K.sok, t, 0.32, X, Y, s.r * 1.05 / K.sok.r, 0.55 * az, FX.ISIK, 0, 0xcfe0ff);
    this._kl(ust, K.tas, t, 0.9, X, Y, 1.05 * y, 1, FX.ESYA);
    this._kl(ust, K.tas, t - 0.03, 0.8, X + 0.6 * MX, Y + 0.3 * MY, 0.8 * y, 1, FX.ESYA, 0, BEYAZ, true);
    for (let j = 0; j < 3; j++) this._ara(ust, K.duman, t - 0.1 - j * 0.24, 2.4, 2.5, 14, X + (rnd(seed, j + 2) - 0.5) * 1.5 * MX, Y + (j - 1) * 0.3 * MY, (1 + 0.4 * rnd(seed, j + 6)) * y, 0.75, FX.TOZ, 0, (j & 1) > 0, 1.1, (rnd(seed, j + 11) - 0.5) * 0.5);
    if (this.kucuk || y > 1) {
      const c = K.mizrak, k = c.k * 2.3 * y, sag = dx < 0 ? 1 : -1, ux = sag * 98 / 112 * c.ax * k, uy = -116 / 128 * c.ay * k, L = Math.sqrt(ux * ux + uy * uy) || 1, nx = -uy / L, ny = ux / L, yuk = 0.25 + 0.75 * Math.exp(-t * 0.9), g = 9 * y;
      for (let j = 1; j < 5; j++) this._leke(ust, X + ux * j * 0.22, Y + uy * j * 0.22, 0.75 * y, SIMSEK, 0.34 * yuk * a);
      ust.renk(0xcfe2ff, 0.5 * yuk * a, 0.12 * yuk * a).ayar(FX.DUZ).alan(X + nx * g * 0.5, Y + ny * g * 0.5, X + ux + nx * g * 0.3, Y + uy + ny * g * 0.3, X + ux - nx * g * 0.3, Y + uy - ny * g * 0.3, X - nx * g * 0.5, Y - ny * g * 0.5);
      ust.renk(BEYAZ, a).ayar(FX.ESYA).klip(c, 0, X, Y, 2.3 * y, 1, dx < 0);
    }
    // Mızrakta kalan yük: sönene dek kısa kollar atar
    if (t > 0.4 && t < 1.7) {
      const f = (t - 0.4) * 3.4, tur = Math.floor(f), q = f - tur, guc = 1 - (t - 0.4) / 1.3;
      this._kl(ust, K.simsek_yer, q, 0.7, X, Y - 4, (0.5 + 0.3 * rnd(seed, tur)) * s.r * 0.5 / K.simsek_yer.r, 0.85 * guc, FX.ISIK, 0, BEYAZ, (tur & 1) > 0);
      this._leke(ust, X, Y - 20, 1.3 * y, SIMSEK, 0.42 * guc * (1 - q * 0.6));
    }
    this._kl(ust, K.simsek, t, 0.42, X, Y, 1.15 * y, 1, FX.ISIK, 0, BEYAZ, ayna);
    this._kl(ust, K.kor, t - 0.03, 1, X, Y, 1.5 * y, 0.9, FX.ISIK, 0, 0xbcd6ff);
  }

  // ================================================================ Yarma

  _yarmaCiz(s) {
    const { alt, ust } = this, K = this.doku.klip, dx = s.tx - s.x, dy = s.ty - s.y, t = s.t, kos = 0.5, bas = clamp01(t / kos), seed = s.seed, sol = clamp01((s.dur - t) / 1.2);
    const l = Math.sqrt(dx * dx / MX / MX + dy * dy / MY / MY) || 1, ux = dx / MX / l, uy = dy / MY / l, ox = -uy * MX, oy = ux * MY, hx = s.x + dx * bas, hy = s.y + dy * bas;
    // Nalların açtığı iki oluk
    for (let o = -1; o <= 1; o += 2) this._cizgi(alt, s.x + ox * 0.42 * o, s.y + oy * 0.42 * o, hx + ox * 0.42 * o, hy + oy * 0.42 * o, 1.15 * this.cizgi, SICAK, 0.5 * sol, sol, 1, 0.9 * Math.exp(-t * 3.5), seed + o);
    // Arkasında büyüyen toz perdesi, iki yana savrulan toprak
    const n = this._adet(20), y = Math.min(1.5, this.yakin);
    for (let i = 0; i < n; i++) {
      const p = i / (n - 1), g = p * kos, yan = (rnd(seed, i) - 0.5) * 1.5 * s.w, q = t - g;
      if (q < 0) break;
      const git = yan * (1 + 0.6 * ease(clamp01(q / 0.9)));
      this._ara(ust, K.toz_puf, q, 1.7 + 0.9 * rnd(seed, i + 9), 3.5 * rnd(seed, i + 29), 10.5, s.x + dx * p + ox * git, s.y + dy * p + oy * git, (1.3 + 1.5 * rnd(seed, i + 19)) * y, 0.85, FX.TOZ, 0, (i & 1) > 0, 0.85, (rnd(seed, i + 39) - 0.5) * 1.6);
      if (!(i % 2) && this.kucuk) this._kl(ust, K.tas, q, 0.75, s.x + dx * p + ox * s.w * (i & 2 ? 0.7 : -0.7), s.y + dy * p + oy * s.w * (i & 2 ? 0.7 : -0.7), 0.75 * y, 1, FX.ESYA, 0, BEYAZ, (i & 2) > 0);
    }
    if (t < 0.7) {                                          // göğsünün önünde sıkışan hava ve toprak
      const a = clamp01(t / 0.05) * clamp01((0.7 - t) / 0.2);
      this._leke(ust, hx, hy, 2, SICAK, 0.26 * a);
      for (let j = 0; j < 3; j++) this._kl(ust, K.toz_puf, (t * 2.4 + j / 3) % 1 * 0.6, 0.9, hx + ux * MX * (0.5 + 0.2 * j) + ox * (j - 1) * 0.8, hy + uy * MY * (0.5 + 0.2 * j) + oy * (j - 1) * 0.8, 1.1 * y, 0.7 * a);
    }
    // Hattın sonunda duruş: toprak yığılır
    this._kl(ust, K.toz_halka, t - kos, 1.2, s.tx, s.ty, 2.3 / K.toz_halka.r, 0.85);
    this._kl(ust, K.tas, t - kos, 0.9, s.tx, s.ty, 1.1 * y, 1, FX.ESYA);
    this._kl(ust, K.kor, t - kos, 0.8, s.tx, s.ty, 1.2 * y, 0.7, FX.ISIK);
  }

  // ================================================================ Nara, Boru, Sancak, fetih: yerde koşan hava

  _nefesCiz(s) {
    const { alt, ust } = this, K = this.doku.klip, t = s.t, X = s.x, Y = s.y, r = s.r, seed = s.seed, tur = s.tur, cephe = ease(clamp01(t / (tur === 2 ? 0.32 : 0.42))), sol = 1 - yumusak(0.18, tur === 3 ? 1.5 : 1.02, t);      // sol: dalga geçince toz çabuk açılır
    const ot = tur === 0 ? 0.6 : tur === 3 ? 0.55 : 0.36, son = clamp01((s.dur - t) / 0.9), az = calm?.matches ? 0.5 : 1;
    // Ot dışa yatar: iz cepheyle büyür. Karda ot yok, savrulan kar vardır
    if (this.kar < 0.6) for (let i = 0; i < 2; i++) {
      const p = clamp01(cephe * 1.15 - i * 0.3), e = r * (0.5 + 0.5 * i) * (0.4 + 0.6 * p);
      if (p > 0) alt.renk(this.ot, ot * p * son * (1 - this.kar)).ayar(FX.ESYA).klip(K.ezik, (i + (seed % 2 < 1 ? 1 : 0)) % 2, X, Y, e / K.ezik.r, 1, i > 0);
    }
    const guc = tur === 0 ? 1 : tur === 2 ? 0.95 : 0.85, hd = tur === 2 ? 0.95 : tur === 3 ? 1.4 : 0.95;
    const vurus = tur === 0 ? 3 : tur === 1 ? 2 : 1;            // ses art arda çarpar
    if (sol > 0) {
      this._kl(ust, K.toz_halka, t, hd, X, Y, r / K.toz_halka.r, 0.95 * guc * sol, FX.TOZ, 0, BEYAZ, seed % 2 < 1);
      this._kl(ust, K.toz_halka, t - 0.05, hd, X, Y, r * 0.93 / K.toz_halka.r, 0.45 * guc * sol, FX.TOZ, 0, BEYAZ, seed % 2 >= 1, 1.05);
      if (tur === 0) this._kl(ust, K.toz_halka, t - 0.16, 0.85, X, Y, r * 0.66 / K.toz_halka.r, 0.4 * sol, FX.TOZ, 0, BEYAZ, seed % 2 < 1);
      // Cepheyle koşan küçük bulutlar: yalnız ön kenarda, içerisi açık kalır
      this._tozlar(ust, X, Y, r * (0.12 + 0.88 * cephe), this._adet(tur === 2 ? 9 : 20), t, 0.9, tur === 2 ? 0.9 : 1.05, 0.6 * guc * sol, seed);
      if (tur < 2) this._tozlar(ust, X, Y, 1 + 0.8 * cephe, this._adet(5), t, 0.55, 1.1, 0.5 * guc * sol, seed + 5);      // atın ayağı dibinden kalkan toz
    }
    // Basınç cephesi: tozun önünde koşan parlak kenar, ilk anda en güçlü
    for (let i = 0; i < vurus; i++) this._kl(ust, K.sok, t - i * 0.12, 0.5, X, Y, r * (1.02 - i * 0.13) / K.sok.r, (1 - i * 0.2) * guc * (1 - 0.45 * this.gece) * az, FX.ISIK, 0.5, 0xfff3da, (i & 1) > 0);
    if (this.kucuk) {                                         // cepheyle savrulan toprak ve ot
      const n = this._adet(tur === 0 ? 7 : 4);
      for (let i = 0; i < n; i++) {
        const b = sirali(i, n) + rnd(seed, i) * 0.8, m = r * (0.35 + 0.5 * rnd(seed, i + 5));
        this._kl(ust, K.tas, t - 0.4 * m / r, 0.7, X + Math.cos(b) * m * MX, Y + Math.sin(b) * m * MY, 0.6 + 0.3 * rnd(seed, i + 15), 0.9, FX.ESYA, 0, BEYAZ, (i & 1) > 0);
      }
    }
    if (tur < 2 && t < 0.35) this._leke(ust, X, Y - 46, 1.9, 0xffe2b0, 0.34 * (1 - t / 0.35) * az);                       // sesin çıktığı an
    if (tur === 3) {
      this._leke(ust, X, Y, r * 0.9, SICAK, 0.34 * Math.sin(Math.min(1, t / 1.2) * Math.PI) * az);
      for (let i = 0; i < 8; i++) this._ara(ust, K.kor, t - 0.09 * i, 1.3, 3.5, 11, X + (rnd(seed, i) - 0.5) * r * 1.3 * MX, Y + (rnd(seed, i + 6) - 0.5) * r * MY, 0.7 + 0.7 * rnd(seed, i + 12), 0.85, FX.ISIK, 0, (i & 1) > 0, 1, 0);
    }
  }

  /** Narayı ya da boruyu duyan askerlerin çeliğinde kısa parıltı: ses komutandan dışa yayılır */
  _pariltiCiz(s) {
    const { ust } = this, K = this.doku.klip, S = this.scene.unitSprites;
    for (let i = 0; i < s.n; i++) {
      const u = S.get(s.ids[i]);
      if (!u || !u.spr.visible) continue;
      const dx = u.curX - s.x, dy = u.curY - s.y, t = s.t - Math.sqrt(dx * dx + dy * dy) / s.r * 0.45;
      if (t < 0 || t > 0.6) continue;
      const p = t / 0.6, h = u.heroic ? 1.5 : 1;
      // Miğferden aşağı kayan ışık, ayak dibinde kalkan toz
      this._leke(ust, u.curX + (p - 0.5) * 22 * h, u.curY - (52 - 26 * p) * h, 0.34 * h * this.yakin, 0xfff0c8, 0.95 * Math.sin(p * Math.PI));
      this._leke(ust, u.curX, u.curY - 24 * h, 0.8 * h * this.yakin, SICAK, 0.24 * Math.sin(p * Math.PI));
      this._kl(ust, K.toz_puf, t, 0.6, u.curX, u.curY + 4, 0.7 * h, 0.5, FX.TOZ, 0, BEYAZ, (i & 1) > 0);
    }
  }

  // ================================================================ Kalkan Duvarı

  _duvarCiz(s) {
    const { ust } = this, K = this.doku.klip, S = this.scene.unitSprites, c = K.kalkan, son = c.n - 1;
    // Asker başına bir kalkan, komutanın önünde yan yana beşli. Arkadan öne: takım listesi sırası yeter, kalkanlar küçüktür
    for (let i = 0; i < s.n; i++) {
      const u = S.get(s.ids[i]);
      if (!u || !u.spr.visible) continue;
      const dx = u.curX - s.x, dy = u.curY - s.y, d = Math.sqrt(dx * dx + dy * dy), t = s.t - d / s.r * 0.22, buyuk = u.heroic ? 1.3 : 1, sag = d > 4 ? dx / d : 0;
      if (t < 0) continue;
      const cik = clamp01((s.dur - 0.3 - s.t) / 0.28), f = Math.min(son, t / 0.24 * son), a = Math.min(1, t / 0.06) * cik, n = u.heroic ? 7 : 1, y = Math.min(1.6, this.yakin) * (u.heroic ? 0.8 : 0.42);
      for (let j = 0; j < n; j++) {
        const o = j - (n - 1) / 2, x = u.curX + (u.heroic ? 0 : sag * 8) + o * KALKAN_EN * MX * y, z = u.curY + (u.heroic ? 55 - o * o * 4.5 : 17) + (1 - cik) * 16, g = Math.max(0, f - Math.abs(o) * 0.7);
        if (cik > 0) ust.renk(BEYAZ, a).ayar(FX.ESYA).klip(c, g, x, z, y);
        if (t < 0.34 && t > 0.1) this._leke(ust, x + (t - 0.22) * 120 * y, z - 40 * y, 0.26 * y, 0xe8f2ff, 0.42 * Math.sin((t - 0.1) / 0.24 * Math.PI));     // çelikte kayan kısa parıltı
      }
      this._kl(ust, K.toz_puf, t, 0.85, u.curX + sag * 10, u.curY + 15 * buyuk, (u.heroic ? 1.9 : 0.9), 0.5, FX.TOZ, 0, BEYAZ, (i & 1) > 0);
    }
    // Kalkanlar yere birlikte vurur: tok bir çelik ışığı ve alçak toz
    const az = calm?.matches ? 0.5 : 1;
    this._kl(ust, K.toz_halka, s.t - 0.1, 1.1, s.x, s.y, s.r / MX * 0.5 / K.toz_halka.r, 0.55 * (1 - yumusak(0.35, 1.1, s.t)));
    this._kl(ust, K.sok, s.t - 0.1, 0.45, s.x, s.y, s.r / MX * 0.62 / K.sok.r, 0.4 * az, FX.ISIK, 0, 0xdde8f4);
    if (s.t < 0.42) this._leke(ust, s.x, s.y + 10, 3, 0xd6e4f2, 0.14 * Math.sin(s.t / 0.42 * Math.PI) * az);
  }

  // ================================================================ sancak

  /** Direk ve dalgalanan kumaş. (x, y) dip; s boy; ini 0..1: göklerden iner; a saydamlık */
  _bayrak(x, y, s, renk, a, seed, ini) {
    const K = this.doku.klip, { alt, ust } = this, dus = (1 - ini) * (1 - ini) * 150;
    this._leke2(alt, x, y, 0.5 * s, a);
    ust.renk(BEYAZ, a).ayar(FX.ESYA).klip(K.direk, 0, x, y - dus, s);
    ust.renk(renk, a).ayar(FX.ESYA).klip(K.kumas, this.now * (K.kumas.fps || 12) + seed * 3, x, y - dus, s, 1, false, 0, true);
  }

  /** Temas gölgesi */
  _leke2(g, x, y, r, a) { g.renk(0x05070a, a * 0.5).ayar(FX.DUZ); g.alan(x - r * 0.5 * MX, y - r * 0.2 * MY, x + r * 0.5 * MX, y - r * 0.2 * MY, x + r * 0.4 * MX, y + r * 0.3 * MY, x - r * 0.4 * MX, y + r * 0.3 * MY); }

  /** Dikili sancak oyuncunun özetinden okunur (heroes.commander.std): sonradan katılan da görür */
  _sancaklar(x0, x1, y0, y1, tum) {
    const { alt, ust } = this, A = this.sancak;
    for (const id in store.players) {
      const pl = store.players[id], st = pl.heroes?.commander?.std;
      if (!st || !(st.until > store.elapsed)) continue;
      const x = st.x * WORLD_SCALE, y = st.y * WORLD_SCALE, rx = st.r * MX, ry = st.r * MY;
      if (x + rx < x0 || x - rx > x1 || y + ry < y0 || y - 220 > y1) continue;
      const renk = sayi(pl.color || '#3b82f6'), kalan = st.until - store.elapsed, a = Math.min(1, 0.35 + kalan * 0.65), foe = hostileTo(id), nabiz = 0.5 + 0.5 * Math.sin(this.now * 2.4 + x);
      if (!tum) {
        const g = this.scene._fxKit?.g;
        g?.lineStyle(3, foe ? COLORS.foe : renk, 0.6 * a).strokeEllipse(x, y, rx * 2, ry * 2);
        continue;
      }
      const yeni = A.t < 1.2 && Math.abs(A.x - x) < 6 && Math.abs(A.y - y) < 6, ini = yeni ? clamp01(A.t / 0.14) : 1, ac = yeni ? clamp01(A.t / 0.5) : 1;
      // Takım renginde yumuşak yer ışığı; sınır kazınmış izdir, rakibinki kızıl korlu ve tırnaklıdır
      this._leke(alt, x, y, st.r * 1.05, renk, (0.12 + 0.04 * nabiz + 0.08 * this.gece) * a * ac);
      this._leke(ust, x, y - 60, st.r * 0.45, renk, (0.10 + 0.04 * nabiz + 0.08 * this.gece) * a * ac);
      this._halka(alt, x, y, rx, ry, 1.3 * this.cizgi, foe ? KIZGIN : acik(renk), a * 0.95, 1, foe ? 1.1 : 0.85 + 0.2 * nabiz, x % 7, ac);
      if (foe) {
        this._tirnak(alt, x, y, st.r, 0.55 * this.cizgi, KIZGIN, a * 0.9, 0.8, x % 7);
        this._halka(ust, x, y, rx, ry, this.cizgi, KIZGIN, a * (0.18 + 0.3 * this.gece + 0.2 * this.kar), 0, 0.9, x % 7, ac);
      }
      if (this.kucuk) for (let i = 0; i < 3; i++) {            // iyileştiren sıcaklık: ağır ağır yükselen tek tük kor
        const f = this.now * 0.42 + i * 0.37 + x * 0.01, tur = Math.floor(f), b = rnd(i + 3, tur) * TAU, m = st.r * 0.8 * Math.sqrt(rnd(i + 9, tur));
        this._kl(ust, this.doku.klip.kor, f - tur, 1, x + Math.cos(b) * m * MX, y + Math.sin(b) * m * MY, 0.75, 0.5 * a * ac, FX.ISIK, 0, 0xffe0a0, (i & 1) > 0);
      }
      const s = 1.12 * Math.min(2.2, this.yakin);
      const px = x + 1.05 * s * MX, py = y - 0.15 * MY;         // alanın merkezi komutanın durduğu yerdir: direk gövdesinden geçmesin diye yanına çizilir
      this._bayrak(px, py, s, renk, a, (x * 0.01) % 7, ini);
      if (yeni) { this._kl(ust, this.doku.klip.tas, A.t - 0.12, 0.8, px, py, 0.95, 1, FX.ESYA); this._kl(ust, this.doku.klip.toz_puf, A.t - 0.12, 0.8, px, py, 1.3, 0.8); }
    }
  }

  /** Borunun hedefi: yere saplanan flama, dibinde toz ve sıcak ışık */
  _isaretCiz(s) {
    const { ust } = this, K = this.doku.klip, ini = clamp01(s.t / 0.16), a = Math.min(1, s.t / 0.06) * clamp01((s.dur - s.t) / 0.45), t = s.t - 0.14, y = Math.min(2.2, this.yakin);
    this._leke(ust, s.x, s.y, 2.4 * Math.min(1.6, y), SICAK, 0.42 * a * (0.8 + 0.2 * Math.sin(s.t * 9)) * ini);
    this._halka(this.alt, s.x, s.y, 1.35 * y * MX, 1.35 * y * MY, 0.8 * this.cizgi, SICAK, 0.95 * a, 1, 0.55, s.seed, ini);
    this._bayrak(s.x, s.y, 1.05 * y, s.renk, a, s.seed, ini);
    this._kl(ust, K.toz_halka, t, 0.95, s.x, s.y, 1.9 * Math.min(1.5, y) / K.toz_halka.r, 0.8);
    this._kl(ust, K.tas, t, 0.75, s.x, s.y, 0.8 * y, 1, FX.ESYA);
    this._kl(ust, K.kor, t, 0.9, s.x, s.y, 1.1 * y, 0.85, FX.ISIK, 0, 0xffe0a0);
  }

  // ================================================================ nişan

  /** heroBar.js → drawAim'in çizim yüzeyi: aynı çağrılar, düz çizgi yerine kazınmış iz ve yumuşak ışık */
  nisan() { return this.doku.hazir ? this.kalem : null; }
}

/** QuadGfx'in nişanda kullanılan çağrıları. Büyük elips: kazınmış sınır · küçük elips: ışık lekesi · çizgi: iz · dolgu: soluk alan */
class NisanKalemi {
  constructor(fx) { this.fx = fx; this.dolgu = 0; this.dolguA = 0; this.cizgi = 0; this.cizgiA = 0; }

  fillStyle(c, a = 1) { this.dolgu = c; this.dolguA = a; return this; }

  lineStyle(_w, c, a = 1) { this.cizgi = c; this.cizgiA = a; return this; }

  strokeEllipse(x, y, w, h) {
    const f = this.fx;
    if (w < 130) f._leke(f.ust, x, y, w / MX * 0.62, this.cizgi, this.cizgiA * 0.34);
    else f._halka(f.alt, x, y, w / 2, h / 2, Math.min(1.05, 0.7 + w / MX * 0.02) * f.cizgi, this.cizgi, Math.min(1, this.cizgiA * 1.25), 0.8, 1.25, (w * 0.013) % 5);
    return this;
  }

  strokeCircle(x, y, r) { return this.strokeEllipse(x, y, r * 2, r * 2); }

  fillEllipse(x, y, w, h) {
    this.fx.alt.renk(this.dolgu, Math.min(1, this.dolguA * 1.5)).ayar(FX.ALAN, 0, 1, 0).elips(x, y, w / 2, h / 2, 1);
    return this;
  }

  fillTriangle(ax, ay, bx, by, cx, cy) {
    this.fx.alt.renk(this.dolgu, this.dolguA > 0.5 ? this.dolguA * 0.85 : this.dolguA * 0.6).ayar(FX.DUZ).alan(ax, ay, bx, by, cx, cy, cx, cy);
    return this;
  }

  lineBetween(ax, ay, bx, by) {
    const f = this.fx;
    f._cizgi(f.alt, ax, ay, bx, by, 0.85 * f.cizgi, this.cizgi, this.cizgiA * 0.8, this.cizgiA, 0.8, 1.35, 2);
    return this;
  }
}
