// Birliklerin çizimi ve ordu işaretleri. BlitzScene'in parçası: buradaki "this" sahnedir (scene.js birleştirir).
import { store, TUVAL } from '../store.js';
import { UnitArt } from '../unitfx.js';
import { TH2 } from '../iso.js';
import { ritimKur } from '../ritim.js';
import { WORLD_SCALE, UNIT_PPU, HERO_KINDS, isHeroKind, hexToInt, dirToFace, FX_UNIT, FX_HEAVY, FX_WILD, KIND_SCALE } from './base.js';

// Temas gölgesi dokusu: ayağın altında koyu çekirdek + pişmiş yapı gölgeleriyle aynı yöne (sağa, hafif yukarı) uzanan yumuşak iz
const SH_W = 176, SH_H = 88, SH_X = 58, SH_Y = 52;

const FREE_MAX = 160;           // bekleyen birim görseli tavanı (her biri 2 Phaser nesnesi)

/** Seçim ve önizleme halkasının durumu. Çizimi emir.js → _tabanlar yapar; burada yalnız açık mı kapalı mı tutulur (birim başına Phaser nesnesi yok) */
class HalkaDurum {
  constructor() { this.visible = false; }
  setVisible(v) { this.visible = !!v; return this; }
  setPosition() { return this; }
  setAlpha() { return this; }
  destroy() {}
}

// ---------------------------------------------------------------- birimin canlandırması
// Kareyi Phaser değil burası yazar: evre (0..1) kesirlidir, adım değişirken korunur, birliğin ritmi (ritim.js) onu küçük paylarla çeker.
// Atlasta olmayan klip (start, stop, trot, attackrun, block, hurt2) hiç istenmez: birim eski yolundan gider.
const TUR = Math.PI * 2, DILIM = Math.PI / 4, BASIK = Math.SQRT1_2;
const YONLER = [['side', true], ['front', true], ['down', false], ['front', false], ['side', false], ['back', false], ['up', false], ['back', true]];      // ekran açısı / 45°
const YON_PAY = 0.11;           // rad: sekizde bir dilimin sınırı bu kadar geçilmeden yön değişmez (titremez)
const VURUS = { attack: 1, attackrun: 1, skill: 1 };
const ITILEN = { f: 'attack_f', b: 'attack_b', l: 'attack_l', r: 'attack_r' };      // itilirken vuruş: üst gövde aynı, ayaklar o yana adımlar
const ADIM = { walk: 1, trot: 2, run: 3 };
const PX_MS = 1000 / UNIT_PPU;  // px/ms → m/sn
const YATMA = 0.236, YATMA_EN = 0.07;      // hız farkına (px/ms) göre gövde yatması; en çok 4°
const BLOK = { soldier: 1, paladin: 1 };
const BASIS = [0, 0.5], BASIS_AT = [0, 0.42];       // evrede ayağın yere bastığı anlar (dörtnalda arka çift, ön çift)

const saril = (a) => a - TUR * Math.round(a / TUR);
const zar = (n) => { n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d); n = Math.imul(n ^ (n >>> 12), 0x297a2d39); return ((n ^ (n >>> 15)) >>> 0) / 4294967296; };

/** Pakette bir: birliklerin ortak yönü ve adımı için askerlerin hâli verilir (metre, m/sn, ham yön) */
function ritimYenile(scene) {
  const R = scene._ritim || (scene._ritim = ritimKur({ yonPay: 0, sapma: 0.2, tempoPay: 0.24 }));
  R.basla(scene.time.now);
  for (const u of scene.unitSprites.values()) {
    R.ekle(u.id, u.ownerId, u.squad, u.kind, u.curX / UNIT_PPU, u.curY / (UNIT_PPU * BASIK), u.hx * PX_MS, u.hy * PX_MS / BASIK, Math.atan2(u.fy / BASIK, u.fx),
      u.heroic ? 'mesgul' : ADIM[u.animName] ? u.animName : u.state === 'idle' && !u.gait ? '' : 'mesgul', u.evre);
  }
  R.bitir();
  for (const u of scene.unitSprites.values()) {            // çıktı pakette bir değişir: birimin kaydına alınır, karede aranmaz
    u.rDuz = R.evre(u.id, 0, 1); u.rBek = R.bekle(u.id); u.rDal = R.dalga(u.id);
    const m = u.state === 'idle' && !u.heroic ? R.yon(u.id, Math.atan2(u.fy / BASIK, u.fx)) : NaN;
    u.bak = m === m ? Math.atan2(Math.sin(m) * BASIK, Math.cos(m)) : Math.atan2(u.fy, u.fx);
  }
}

/** Alınan yol x (m) → klibin evresi: basan ayak yerinde kalır. yol[i]: i. karenin başında alınmış yol */
function yoldan(k, x) {
  const y = k.yol, n = y.length - 1;
  let i = 0;
  while (i < n - 1 && y[i + 1] < x) i++;                   // yol bittikten sonraki toparlanma kareleri atlanmaz
  return Math.min(1, (i + Math.max(0, x - y[i]) / (y[i + 1] - y[i] || 1)) / n);
}

/** Klibe geçer. tek: bitene kadar süren tek seferlik klip */
function gec(scene, u, ad, evre, tek = '') {
  if (scene._ozen && u.klip && !u.cast && !(ADIM[ad] && ADIM[u.animName])) UnitArt.erit(u.spr, 90);
  u.animName = ad; u.evre = evre; u.tek = tek; u.klip = null; u.alinan = 0;
}

/** Hıza göre adım; eşikler iki klibin hızının geometrik ortası, gecikmeli: iki adım arasında gidip gelmez */
function adimSec(u, v) {
  const Y = u.yeti, g = u.gait;
  if (v > (g === 'run' ? Y.kos * 0.786 : Y.kos)) return 'run';
  return Y.tempo && v > (g === 'run' || g === 'trot' ? Y.tempoda * 0.786 : Y.tempoda) ? 'trot' : 'walk';
}

/** Dövüşe giriş: bilinen vuruş aralığında sıradaki darbeye yetişecek yerden; ilk darbe bekleniyorsa silah kalkık durur (combat.js → strike indirir) */
function vurusaGir(scene, u, ad, time) {
  const hit = UnitArt.klip(u.uKey, ad, u.face)?.hit ?? 0.5, g = u.atkGap, biliniyor = g && time - u.atkAt < g * 1.6;
  let e = 0;
  if (biliniyor) { e = hit + (time - u.atkAt) / g; e -= Math.floor(e); u.atkTs = 1 / g; }
  gec(scene, u, ad, e);
  u.bekV = !biliniyor; u.bekT = 0;
}

/** Yerinde vururken kalabalığın ittiği asker hangi yana adımlar ('' yerinde). Yön, öteki belirgin baskın gelene kadar değişmez */
function itilen(u, v) {
  const o = u.itY;
  if (v < (o ? 0.3 : 0.5)) return '';
  const X = u.dirX, Y = u.dirY * Math.SQRT2, hx = u.hx, hy = u.hy * Math.SQRT2, il = hx * X + hy * Y, ya = (hy * X - hx * Y) * (u.flip ? -1 : 1), ai = Math.abs(il), ay = Math.abs(ya);      // ya: askerin sağı; aynalanan resimde sağ sol değişir
  if (o && (o === 'f' ? il : o === 'b' ? -il : o === 'r' ? ya : -ya) > (ai > ay ? ai : ay) * 0.6) return o;
  return ai > ay ? (il > 0 ? 'f' : 'b') : ya > 0 ? 'r' : 'l';
}

function dovus(scene, u, time) {
  const ad = u.animName, v = u.vMs, son = time - u.atkAt;
  u.gait = '';
  if (u.tek === 'block' && u.evre < 1) return;
  if (VURUS[ad]) {
    if (ad === 'attackrun' && v < 0.8) { const b = u.bekV; gec(scene, u, 'attack', u.evre); u.bekV = b; }      // durdu: aynı savuruş yerinde sürer
    // İki vuruş arasında yenen darbe kalkanla karşılanır; kendi vuruşuna yetişemeyecekse karşılanmaz
    else if (BLOK[u.kind] && u.vur && time - u.vur < 200 && time - u.vurT > 1300 && u.atkGap && son > u.atkGap * 0.14 && u.atkGap - son > 560 && u.yeti.block) { u.vurT = time; gec(scene, u, 'block', 0, 'block'); }
    return;
  }
  vurusaGir(scene, u, v > 1.6 && u.yeti.attackrun ? 'attackrun' : 'attack', time);
}

function gidis(scene, u, dt, time) {
  const v = u.vMs, ist = u.ist * PX_MS, durdu = u.state === 'idle', fren = u.yeti.stop && (u.gait === 'run' || u.gait === 'trot');
  if (durdu ? v > 0.5 && !fren && u.tek !== 'stop' : v > 0.12 || ist > 0.2) {
    u.bekT = 0;
    if (u.tek === 'start') {
      if (u.evre < 1) return;
      u.gait = adimSec(u, Math.max(v, ist));
      gec(scene, u, u.gait, 0);
      u.oyn = 1;
      return;
    }
    const yeni = !u.gait;
    if (yeni) u.durT = time;
    // Kalkış: istenen hız yürüyüşü aşıyorsa ilk itiş ayrı kliptir. Kalabalıkta bir an duraksayan yeniden kalkmaz
    if ((yeni || (u.gait === 'walk' && time - u.durT < 250)) && ist > 1.4 && time - u.altT > 350 && u.yeti.start) { u.gait = 'run'; gec(scene, u, 'start', 0, 'start'); return; }
    const g = adimSec(u, v);
    if (u.animName !== g) { const adimda = ADIM[u.animName]; gec(scene, u, g, adimda ? u.evre : 0); if (!adimda) u.oyn = 0.6; }
    u.gait = g; u.tek = '';
    return;
  }
  if (VURUS[u.animName] && !u.bekV && u.evre > 0.45 && u.evre < 0.96) return;      // hedef düştü: başlamış savuruş tamamlanır
  if (u.gait) {
    if (fren && u.tek !== 'start') {                      // fren klibi sağ ayağın bastığı yerden başlar: en yakın basış beklenir
      u.bekT += dt;
      const e = u.evre * 2, uzak = Math.abs(e - Math.round(e));
      if (u.bekT < 0.05 || (uzak > 0.2 && u.bekT < 0.17)) return;
      gec(scene, u, 'stop', 0, 'stop');
    } else u.tek = '';
    u.gait = ''; u.altT = time; u.bekT = 0;
  }
  if (u.vur && time - u.vur < 200 && time - u.vurT > 900) {      // dururken yenen darbe: kalkan duvarında karşılar, yoksa sarsılır
    u.vurT = time;
    if (u.wall && u.yeti.block) gec(scene, u, 'block', 0, 'block'); else yara(scene, u);
    return;
  }
  if ((scene.game.loop.frame + u.id & 7) && u.animName === 'idle') return;
  // Çevresine bakma, otlama, koklama: birliğin sırası geldikçe, ortadan dışa yayılarak, askerlerin bir bölümünde
  const sira = Math.floor(time / 17000 + (u.ownerColor % 97) / 97 + u.squad * 0.37 - u.rDal * 0.09 - (u.id % 7) * 0.012);
  if (sira !== u.altN) {
    const ilk = u.altN < 0, kurt = u.ownerId === 'wild', z = zar(u.id * 131 + sira);
    u.altN = sira;
    if (!ilk && !u.tek && !u.heroic && z < (u.kind === 'knight' ? 0.5 : kurt ? 0.6 : 0.34)) {
      const alt = u.kind === 'knight' ? 'graze' : kurt && z < 0.4 ? 'idle3' : 'idle2';
      if (UnitArt.klip(u.uKey, alt, u.face)?.ad === alt) { gec(scene, u, alt, 0, 'alt'); return; }
    }
  }
  if (u.tek && u.evre < 1) return;
  if (u.animName !== 'idle') gec(scene, u, 'idle', 0);
}

function yara(scene, u) {
  u.savNo++;
  gec(scene, u, u.savNo + u.id & 1 && u.yeti.hurt2 ? 'hurt2' : 'hurt', 0, 'hurt');
}

/** Birimin yönü, klibi ve karesi. Uzak bakışta birkaç karede bir çağrılır: dt aradan geçen süredir */
function birimAyrinti(u, dt, time, frozen) {
  const st = u.state, v = u.vMs;
  u.islenen = st;
  // 1) Yön: yürürken gidiş, dövüşürken hedef, dururken birliğin ortak yönü. Dönüş hızlı ama kesintisizdir: aradaki yönlerden geçer
  let a;
  if (st !== 'attack' && v > (st === 'idle' ? 0.5 : 0.15) && (u.hx || u.hy)) a = Math.atan2(u.hy, u.hx);
  else a = u.bak;
  if (u.sek < 0) u.aci = a;
  const f = saril(a - u.aci);
  if (f || u.sek < 0) {
    const h = (st === 'attack' ? 16 : 6 + 4 * Math.abs(f)) * dt;
    u.aci = saril(u.aci + (f > h ? h : f < -h ? -h : f)); u.dirX = Math.cos(u.aci); u.dirY = Math.sin(u.aci);
  }
  if (u.sek < 0 || Math.abs(saril(u.aci - u.sek * DILIM)) > DILIM / 2 + YON_PAY) {
    u.sek = Math.round(u.aci / DILIM) & 7;
    const y = YONLER[u.sek];
    if (u.face !== y[0]) { u.face = y[0]; u.klip = null; }
    u.flip = y[1];
  }

  // 2) Klip
  if (st === 'attack') dovus(this, u, time);
  else if (st === 'idle' || st === 'walk' || st === 'run') gidis(this, u, dt, time);
  else {
    u.gait = '';
    if (st === 'hurt') { if (u.tek !== 'hurt') yara(this, u); } else if (u.animName !== st) gec(this, u, st, 0);
  }
  u.atkOn = !!VURUS[u.animName];
  if (u.yeti.adimli) {
    const y = u.animName === 'attack' ? itilen(u, v) : '';
    if (y !== u.itY) { if (this._ozen && u.klip && !u.cast && u.animName === 'attack') UnitArt.erit(u.spr, 90); u.itY = y; u.klip = null; }
    if (y && !u.klip) u.klip = UnitArt.klip(u.uKey, ITILEN[y], u.face);
  }
  const k = u.klip || (u.klip = UnitArt.klip(u.uKey, u.animName, u.face) || UnitArt.klip(u.uKey, 'idle', u.face));
  if (!k) return;
  u.animKey = k.key;

  // 3) Evre. Adım hızı yer hızına eşlenir (ayak kaymaz)
  if (frozen) dt *= 0.02;
  const e0 = u.evre, ad = u.animName;
  let e;
  if (ADIM[ad]) {
    const ts = Math.min(1.9, Math.max(0.5, v / u.yeti[ad]));
    u.oyn += (ts - u.oyn) * Math.min(1, dt * 10);
    e = e0 + dt * (u.oyn / k.sn + u.rDuz);
    if (this._yakin && this._adimFx && !u.cast) {
      const B = u.yeti.dort ? BASIS_AT : BASIS;
      for (let i = 0; i < 2; i++) if ((e0 <= B[i] && e > B[i]) || e > 1 + B[i]) this._adimFx(u, 1 - i, Math.min(1, (ad === 'walk' ? 0.3 : ad === 'trot' ? 0.55 : 0.8) * (0.6 + 0.4 * ts)));
    }
    e -= Math.floor(e);
  } else if (ad === 'idle') {
    e = time / 1000 / k.sn + u.rBek;
    e -= Math.floor(e);
  } else if (u.atkOn) {
    e = e0 + dt * 1000 * (u.atkGap ? u.atkTs || 1 / u.atkGap : 0.001 / k.sn);
    if (u.bekV && e > k.hit - 0.12) { e = Math.max(e0, k.hit - 0.12); if ((u.bekT += dt) > 1.6) u.bekV = false; }
    if (e >= 1) {
      e -= Math.floor(e);
      u.savNo++;
      // Üç savuruştan biri öteki yandan gelir (attack2), atlasta o yönde varsa
      const n = BLOK[u.kind] && zar(u.id * 17 + u.savNo) < 0.36 && !u.itY && UnitArt.klip(u.uKey, 'skill', u.face)?.ad === 'skill' ? 'skill' : 'attack';
      if (n !== ad) { gec(this, u, n, e); u.klip = UnitArt.klip(u.uKey, n, u.face); u.animKey = u.klip.key; }
    }
  } else {
    e = e0 + dt / k.sn;
    // Kalkış alınan yolla, duruş kalan yolla ilerler; asker takılırsa klip yarı hızla sürer, uçup gitmez
    if (k.yol && (ad === 'start' || ad === 'stop')) {
      const y = yoldan(k, ad === 'start' ? (u.alinan += v * dt) : k.yol[k.yol.length - 1] - (u.kal > 2 ? u.kal / UNIT_PPU : 0));
      e = Math.max(e0 + dt / k.sn * (ad === 'stop' && u.kal <= 2 ? 1 : 0.5), e0 ? Math.min(y, e0 + dt / k.sn * 2.4) : ad === 'stop' ? y * 0.8 : y);
    }
    if (this._yakin && this._adimFx && (ad === 'stop' ? e0 < 0.12 && e >= 0.12 : ad === 'start' && e0 < 0.7 && e >= 0.7)) this._adimFx(u, 1, ad === 'stop' ? 1 : 0.7);
    if (e >= 1 && !u.tek) e = store.manifest.units[u.uKey]?.anims?.[k.ad]?.loop ? e - Math.floor(e) : 1;
    else if (e > 1) e = 1;
  }
  u.evre = e;

  // 4) Gövde hızlanırken öne, yavaşlarken geriye yatar; dönme ayak noktasındadır
  const y = this._yatar && !u.cast && !frozen ? Math.min(YATMA_EN, Math.max(-YATMA_EN, u.ivme * YATMA)) : 0;
  if (y || u.egim) {
    u.egim += (y - u.egim) * Math.min(1, dt * 14);
    if (Math.abs(u.egim) < 0.004 && Math.abs(y) < 0.004) u.egim = 0;
    u.spr.rotation = u.egim;
  }
  if (u.cast) return;                                    // komutanın yetenek klibi: kareyi heroClips yazar
  const K = u.klip, i = Math.floor(e * K.n + 1e-6);
  UnitArt.yaz(u.spr, K.kare[i < K.n ? i : K.n - 1]);
  UnitArt.flip(u.spr, u.flip);
}

// ---------------------------------------------------------------- komutanın yetenek klipleri
// Klip kendi zamanıyla değil sunucunun vuruş anıyla oynar: hazırlık vuruşa kadar uzar ya da kısalır (UnitArt.clip → prep, drop),
// at tepede bekler, vuruş karesi 'cast.ms' dolunca gelir. Yürüyüş ve duruş altta sürer; klip bitince kaldığı yerden görünür.
const CAST_CLIP = { quake: 'slam', doom: 'slam', spear: 'throw', warcry: 'raise', shieldwall: 'raise', rally: 'raise', banner: 'raise' };
const EARLY_MS = 60;            // vuruş olayı tik ve paket yuvarlamasıyla 'cast.ms'den 50-100 ms önce gelir: mızrak ona yetişsin
const HOLD_MS = 130;            // tepede bekleyen at ön ayaklarını bu aralıkla savurur
const WALK_MS = 1.4;            // m/sn: altı, askerlerin duran komutanı itelemesidir; klip bozulmaz
const casting = [];             // klibi oynayan komutanlar (birim kayıtları)

/** Hazırlıkta geçen e ms, vuruşa kalan r ms → sıradaki yer */
function windPos(c, k, e, r) {
  if (r <= k.drop) {
    let i = k.hit;
    for (let left = r; left > 0 && i > k.h1 + 1; ) left -= k.ms[--i];
    return i;
  }
  let t = e / c.pace;
  for (let i = 0; i < k.h0; i++) if ((t -= k.ms[i]) < 0) return i;
  return k.h1 > k.h0 ? k.h0 + (Math.floor(t * c.pace / HOLD_MS) % (k.h1 - k.h0 + 1)) : k.h0;
}

/** Mızrak nişanda: son hazırlık karesinde imlece dönük bekler. Vazgeçilirse ya da komutan yürürse biter (-1); atışta sunucunun olayını kısa süre bekler */
function aimPos(scene, u, c, k, time) {
  if (store.abilityAim === c.ab) c.out = 0; else if (!c.out) c.out = time;
  if (u.vMs > WALK_MS || u.state !== 'idle' || c.out && time - c.out > 350) return -1;
  const p = scene.input.activePointer;
  if (!c.out && !p.wasTouch) turnClip(c, p.worldX - u.curX, p.worldY - u.curY);
  return windPos(c, k, time - c.t0, Infinity);
}

function turnClip(c, dx, dy) {
  const f = dirToFace(dx, dy), v = f.face === 'up' || f.face === 'down';     // kliplerin düz ön ve arka yönü yok: çapraza döner
  c.face = f.face === 'up' ? 'back' : f.face === 'down' ? 'front' : f.face;
  c.flip = v ? dx >= 0 : f.flip;
}

/** Karenin sonunda: scene.js birimin olağan karesini seçtikten sonra komutanınki klipten yazılır */
function heroClips(time, delta) {
  for (let n = casting.length - 1; n >= 0; n--) {
    const u = casting[n], c = u.cast, k = c?.clip;
    let i = -1;
    if (k && this.unitSprites.get(u.id) === u && (c.aim || time - c.t0 < 9000)) {
      if (c.aim) i = aimPos(this, u, c, k, time);
      else if (time < c.hitAt) i = windPos(c, k, time - c.t0, c.hitAt - time);
      else {
        // Vuruştan sonra yürüyen ya da dövüşen komutan çabuk toparlanır: ayak yerde kaymasın
        c.post += (c.post ? delta : Math.min(delta, time - c.hitAt)) * (c.post > k.ms[k.hit] && (u.vMs > WALK_MS || u.state === 'attack' || u.state === 'hurt') ? 2.2 : 1);
        for (let t = c.post, j = k.hit; j < k.ms.length; j++) if ((t -= k.ms[j]) < 0) { i = j; break; }
      }
    }
    if (i < 0) {                                      // bitti ya da komutan düştü
      if (c && u.spr._rec === u) u.animKey = '';      // olağan klip gelecek karede, evresi korunarak görünür
      u.cast = null;
      casting[n] = casting[casting.length - 1]; casting.length--;
      continue;
    }
    if (!u.spr.visible) continue;
    UnitArt.yaz(u.spr, this.textures.get('u_' + u.uKey).get(k.names[c.face][i]));      // ek sayfadaki klipten gelmiş olabilir
    UnitArt.flip(u.spr, c.flip);
  }
}

export default {
  _birimAyrinti: birimAyrinti,

  /** Yetenek olayı (combat.js her olayı verir): hazırlıkta ve vuruşta komutanın klibini sürer */
  _heroCast(ev) {
    const type = ev.type, ab = type === 'cast' || type === 'castEnd' ? ev.ab : type, name = CAST_CLIP[ab];
    if (!name) return;
    const u = this.unitSprites.get(ev.unitId), now = this.time.now, c = u?.cast;
    if (!u || !u.heroic) return;
    if (type === 'castEnd') { if (c && !c.aim && c.ab === ab && now < c.hitAt) c.clip = null; return; }
    if (type !== 'cast' && c && !c.aim && c.ab === ab && !c.struck) { c.struck = true; if (now < c.hitAt) c.hitAt = now; return; }
    const cfg = store.config?.heroAbilities?.[u.kind]?.[ab];
    // Anında işleyen yetenekte hazırlık yalnız görüntüdür: olayla başlar
    const ms = type === 'cast' ? Math.max(0, (ev.ms || 0) - EARLY_MS) : cfg?.instant ? (cfg.wind || 0) * 1000 / (store.timeScale || 1) : 0;
    const to = ab === 'spear' && Number.isFinite(ev.fx);
    this._playClip(u, ab, ms, to ? ev.fx : u.fx, to ? ev.fy : u.fy, type !== 'cast');
  },

  /** ms: vuruşa kalan süre; Infinity: nişanda bekler (aimPos) */
  _playClip(u, ab, ms, dx, dy, struck) {
    const clip = UnitArt.clip(u.uKey, CAST_CLIP[ab]), now = this.time.now;
    if (!clip) return;
    const aim = ms === Infinity, pace = aim ? 1 : Phaser.Math.Clamp((ms - clip.drop) / (clip.prep + 60), 0.1, 1.7);
    const t0 = u.cast?.aim && u.cast.ab === ab ? now - clip.prep * pace - 1 : now;      // nişandan çıkan mızrak zaten gerili
    u.cast = { ab, clip, face: 'front', flip: false, t0, hitAt: now + ms, post: 0, struck, pace, aim, out: 0 };
    turnClip(u.cast, dx, dy);
    if (!casting.includes(u)) casting.push(u);
    if (!this._clipOn) {
      this._clipOn = true;
      this.events.on('postupdate', heroClips, this);
      this.events.once('shutdown', () => { this._clipOn = false; casting.length = 0; this.events.off('postupdate', heroClips, this); });
    }
  },

  _shadowTexture() {
    const key = 'unit_shadow';
    if (this.textures.exists(key)) return key;
    const c = document.createElement('canvas'); c.width = SH_W; c.height = SH_H;
    const g = c.getContext('2d', TUVAL);
    const blob = (x, y, rx, ry, rot, a) => {
      g.save(); g.translate(x, y); g.rotate(rot); g.scale(rx, ry);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      gr.addColorStop(0, `rgba(5,12,10,${a})`); gr.addColorStop(0.5, `rgba(5,12,10,${a * 0.8})`); gr.addColorStop(0.8, `rgba(5,12,10,${a * 0.28})`); gr.addColorStop(1, 'rgba(5,12,10,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill(); g.restore();
    };
    blob(SH_X + 40, SH_Y - 10, 70, 21, -0.2, 0.66);
    blob(SH_X, SH_Y, 42, 24, 0, 0.80);
    this.textures.addCanvas(key, c);
    return key;
  },

  /** Uzak bakışta birim biraz irileşir: siluet ve takım rengi okunur kalsın (yakında gerçek ölçek) */
  _unitLod(camZoom) {
    const k = Math.round(Phaser.Math.Clamp(1 + (0.44 - camZoom) * 1.25, 1, 1.3) * 20) / 20;
    if (k === this._unitLodK) return;
    this._unitLodK = k;
    for (const u of this.unitSprites.values()) this._applyUnitScale(u);
  },

  _applyUnitScale(u) {
    const k = this._unitLodK || 1;
    u.spr.setScale(u.baseSc * k);
    u.shadow.setScale(u.shSc * k);
    u.h = Math.round(u.baseH * k);
  },

  _resolveUnitKey(kind, ownerId) {
    if (kind === 'wolf_alpha') {
      if (store.manifest?.units?.wolf_alpha && this.textures.exists('u_wolf_alpha')) return 'wolf_alpha';
      return 'wolf';
    }
    if (kind === 'wolf') return 'wolf';
    // WebGL TeamColor shader aktifken TÜM oyuncular (dost + tüm düşmanlar) _blue temel dokusunu kullanıp
    // sunucu-otoriteli kanonik `owner.color` rengine boyanır — böylece her kullanıcı aynı oyuncuyu AYNI renkte görür!
    const team = this.hasTeamShader ? 'blue' : (ownerId === store.myPlayerId ? 'blue' : 'red');
    const exact = `${kind}_${team}`;
    if (store.manifest?.units?.[exact] && this.textures.exists('u_' + exact)) return exact;
    if (kind === 'paladin') return `soldier_${team}`;
    return `soldier_${team}`;
  },

  /** Ölen birimin görselleri bekleyen listeye döner: savaşta saniyede onlarca Phaser nesnesi kurup yıkılmaz */
  _takeUnitSprites() {
    const free = this._unitFree || (this._unitFree = []);
    if (free.length) {
      const f = free.pop();
      f.spr.setVisible(true).setActive(true); f.shadow.setVisible(true).setActive(true);
      return f;
    }
    const key = this._shadowTexture();
    const shadow = this.add.image(0, 0, key).setDepth(82);
    if (this.hasTeamShader) { shadow.setPipeline('TeamColor'); shadow.tintFill = FX_WILD; }
    const selRing = new HalkaDurum(), prevRing = new HalkaDurum();
    const spr = this.add.sprite(0, 0, key);
    spr.removeFromUpdateList();                       // karesini birimAyrinti yazar
    return { spr, shadow, selRing, prevRing };
  },

  _freeUnitSprites(rec) {
    const { spr, shadow, selRing, prevRing } = rec;
    spr._rec = null;
    if (this._unitFree.length >= FREE_MAX) { spr.destroy(); shadow.destroy(); selRing.destroy(); prevRing.destroy(); return; }
    spr.rotation = 0;
    spr.setVisible(false).setActive(false); shadow.setVisible(false).setActive(false);
    selRing.setVisible(false); prevRing.setVisible(false);
    this._unitFree.push({ spr, shadow, selRing, prevRing });
  },

  _syncUnits() {
    const tick = this._unitTick = (this._unitTick || 0) + 1;
    const units = store.units || [];
    const gone = this._gone || (this._gone = []);      // bu pakette ölenlerin son hâli: cansız beden aynı yerde, aynı yöne bakarak düşer
    gone.length = 0;
    let etkili = 0;                                    // nara, kalkan ya da boru etkisindeki birim sayısı (koruma.js)
    // Paket aralığı (ms, yumuşatılmış): birim hedefine bu sürede sabit hızla kayar (unitfx.js → glide)
    const at = performance.now(), gap = at - (this._unitsAt || 0);
    this._unitsAt = at;
    if (gap > 20 && gap < 600) this._unitsGap = (this._unitsGap || 100) + (gap - (this._unitsGap || 100)) * 0.15;
    const left = (this._unitsGap || 100) * 1.25;
    this._goneOld = document.hidden || at - this.time.now > 1500;   // kare işlenmiyordu (komutan gözü, gizli sekme): çoktan ölenler dönüşte düşmez

    for (const u of units) {
      if (u.cr || u.sw || u.ral) etkili++;
      const tx = u.x * WORLD_SCALE, ty = u.y * WORLD_SCALE;
      let rec = this.unitSprites.get(u.id);
      if (!rec) {
        const uKey = this._resolveUnitKey(u.t, u.o), um = store.manifest?.units?.[uKey];
        if (!um || !this.textures.exists('u_' + uKey)) continue;
        const isHero = HERO_KINDS.has(u.t);
        const isBig = isHero || u.t === 'knight' || u.t === 'wolf' || u.t === 'wolf_alpha';
        const shadowW = isHero ? 66 : u.t === 'wolf_alpha' ? 54 : isBig ? 44 : u.t === 'paladin' ? 38 : 34;
        const cosRing = isHero && store.players?.[u.o]?.ring;
        const { spr, shadow, selRing, prevRing } = this._takeUnitSprites();
        shadow.setTexture(this._shadowTexture()).setOrigin(SH_X / SH_W, SH_Y / SH_H).setPosition(tx, ty + 4);
        spr.setTexture('u_' + uKey, UnitArt.firstFrame(uKey)).setFlipX(false).setOrigin(um.ax / um.fw, um.ay / um.fh)
          .setPosition(tx, ty).setDepth(1000 + (ty / TH2) * 10 + 3);
        spr._ox = undefined;                          // UnitArt.flip ilk çağrıda bu görselin orijinini öğrenir
        const ownerCol = this._ownerColorInt(u.o);
        // Kimlikten sabit ton ve boy farkı: aynı sınıf yan yana kopya gibi durmaz; komutan hep aynı görünür
        const vary = isHero ? 8 : (Math.imul(u.id | 0, 2654435761) >>> 0) >> 24;
        const fxCode = (u.o === 'wild' ? FX_WILD : u.t === 'paladin' ? FX_HEAVY : FX_UNIT) + (vary & 15) / 16;
        const baseSc = ((KIND_SCALE[u.t] || 1) * (isHero ? 1 : 0.965 + (vary >> 4) * 0.0047)) / (um.k || 1.8);
        this._applyFx(spr, u.o, fxCode);
        rec = {
          id: u.id, seen: tick, ownerId: u.o, ownerColor: ownerCol, kind: u.t, uKey,
          curX: tx, curY: ty, targetX: tx, targetY: ty, left: 0, vMs: 0, hx: 0, hy: 0, ist: 0, ivme: 0, kal: 0, alinan: 0,      // hız (px/ms), istenen hız, ivme, kalan yol (unitfx.js → yuru) · klipte alınan yol (m)
          hp: u.hp, mhp: u.mhp, state: u.s || 'idle', squad: u.sq || 0,
          stance: u.st || 'a',
          winterSick: !!u.wk,
          heroic: isHeroKind(u.t), cry: !!u.cr, wall: !!u.sw, ral: !!u.ral,
          vetLvl: u.vl || 1,
          hs: u.hs || 0,
          hpShown: u.hp,
          healFlashUntil: 0,
          hitFlashUntil: 0,
          combatUntil: (u.s === 'attack' || u.s === 'hurt') ? this.time.now + 1600 : 0,
          fx: u.fx || 0, fy: u.fy || 1,
          atkAt: 0, atkGap: 0, atkTs: 0, atkOn: false,  // son darbesi, vuruş aralığı (ms), klip hızı (combat.js → strike)
          spr, shadow, selRing, prevRing,
          halkaRenk: cosRing ? hexToInt(cosRing) : 0,   // hazineden takılan komutan halkası (yalnız görünüm; emir.js çizer)
          hal: 0, halV: false, halT: 0, halY: NaN, emir: null,   // tabanın açılması, süresi, yönü · bağlı olduğu emir
          // Canlandırma (birimAyrinti): klibi, evresi 0..1, oynatma hızı, süren tek seferlik klip, adımı
          yeti: UnitArt.yeti(uKey), rDuz: 0, rBek: 0, rDal: 0, bak: 0,
          klip: null, animKey: '', animName: '', evre: 0, oyn: 1, tek: '', itY: '', gait: '', durT: 0, bekT: 0, altT: -1e4, altN: -1,
          aci: NaN, sek: -1, face: 'front', flip: false, dirX: 0, dirY: 0, egim: 0, vur: 0, vurT: 0, savNo: 0, bekV: false,
          h: 0, baseH: (um.boy || um.fh * 0.56) * baseSc,
          cast: null,                                   // komutanın yetenek klibi (_heroCast)
          baseSc, shSc: shadowW / 80, fxCode,
        };
        spr._rec = rec;
        this._applyUnitScale(rec);
        this.unitSprites.set(u.id, rec);
        this._yeniBirim = true;
      } else {
        const now = this.time.now;
        rec.seen = tick;
        if (u.hp < rec.hp) {
          rec.hitFlashUntil = now + 135;
          rec.combatUntil = now + 2400;
          rec.vur = now;                                // darbeyi karşılar ya da sarsılır (birimAyrinti)
        } else if (u.hp > rec.hp) {
          // Can YÜKSELDİ -> bar yeşile döner (şifa animasyonu 1.2 sn sürer)
          rec.healFlashUntil = now + 1200;
        } else if (u.s === 'attack' || u.s === 'hurt') {
          rec.combatUntil = now + 1500;
        }
        const nextCol = this._ownerColorInt(u.o);
        if (u.o !== 'wild' && rec.ownerColor !== nextCol) {
          rec.ownerColor = nextCol;
          this._applyFx(rec.spr, u.o, rec.fxCode);
        } else if (!rec.flashUntil && rec.spr.tintFill !== rec.fxCode) {
          this._applyFx(rec.spr, u.o, rec.fxCode);   // vuruş parlaması bitince (kurtta) görsel sınıf geri gelir
        }
        rec.targetX = tx; rec.targetY = ty; rec.left = left;
        if (rec.fpHold) this._fpKeepHold(rec);
        rec.hp = u.hp; rec.mhp = u.mhp;
        rec.state = u.s || 'idle';
        if (rec.heroic && !rec.cast && store.abilityAim === 'spear' && rec.ownerId === store.myPlayerId && rec.state === 'idle' && rec.vMs < WALK_MS) this._playClip(rec, 'spear', Infinity, rec.fx, rec.fy, false);
        rec.squad = u.sq || 0;
        rec.stance = u.st || 'a';
        rec.winterSick = !!u.wk;
        rec.cry = !!u.cr; rec.wall = !!u.sw; rec.ral = !!u.ral;
        rec.vetLvl = u.vl || 1;
        rec.hs = u.hs || 0;
        const fx = u.fx || 0, fy = u.fy || 0;
        if (fx * fx + fy * fy > 0.0025) { rec.fx = fx; rec.fy = fy; }
      }
    }

    for (const rec of this.unitSprites.values()) {
      if (rec.seen === tick) continue;
      this._freeUnitSprites(rec);
      this.unitSprites.delete(rec.id);
      gone.push(rec);
    }
    this._etkili = etkili;
    ritimYenile(this);
    this.syncSelectionVisuals();
  },

  syncSelectionVisuals() {
    for (const rec of this.unitSprites.values()) {
      const sel = rec.ownerId === store.myPlayerId && store.selectedUnitIds.has(rec.id);
      rec.selRing.setVisible(sel && rec.spr.visible);
    }
  },

  /** Uzak kıta görünümünde stratejik ordu önizleme sancağına dokunmayı algılar */
  _pickArmyMarkerAt(wx, wy, filter = 'any') {
    if (!this._armyMarkerHits?.length) return null;
    let best = null, bestD = Infinity;
    for (const h of this._armyMarkerHits) {
      if (filter === 'own' && h.ownerId !== store.myPlayerId) continue;
      if (filter === 'hostile' && !this._isHostileOwner(h.ownerId)) continue;
      const d = Math.hypot(wx - (h.cx + h.ox), wy - (h.cy - h.kalk));       // rozet, asker görünürken üstüne kalkar
      if (d <= h.hitR && d < bestD) {
        bestD = d;
        best = h;
      }
    }
    return best;
  },

  /** Yakın duran aynı sahipli birlikler tek rozette toplanır → this._armies (ilk n'i geçerli; kayıtlar yeniden kullanılır) */
  _clusterArmies(dist2, time) {
    const A = this._armies || (this._armies = Object.assign([], { n: 0 }));
    A.n = 0;
    for (const u of this.unitSprites.values()) {
      const dxT = u.targetX - u.curX, dyT = u.targetY - u.curY;
      const moving = u.state === 'walk' || u.state === 'run' || dxT * dxT + dyT * dyT > 36;
      let cl = null;
      for (let i = 0; i < A.n && !cl; i++) {
        const o = A[i], dx = u.curX - o.cx, dy = u.curY - o.cy;
        if (o.ownerId === u.ownerId && dx * dx + dy * dy <= dist2) cl = o;
      }
      if (!cl) {
        cl = A[A.n] || (A[A.n] = { recs: [], unitIds: [] });
        A.n++;
        cl.ownerId = u.ownerId; cl.isWild = u.ownerId === 'wild';
        cl.recs.length = cl.unitIds.length = 0;
        cl.count = cl.sumX = cl.sumY = cl.sumFx = cl.sumFy = cl.hitR = 0;
        cl.anySelected = cl.inCombat = cl.moving = cl.hasAlpha = false;
        cl.kalk = cl.ox = 0;
      }
      cl.recs.push(u); cl.unitIds.push(u.id);
      cl.count++;
      cl.sumX += u.curX; cl.sumY += u.curY;
      cl.cx = cl.sumX / cl.count; cl.cy = cl.sumY / cl.count;
      if (u.ownerId === store.myPlayerId && store.selectedUnitIds.has(u.id)) cl.anySelected = true;
      if (u.state === 'attack' || u.state === 'hurt' || time < u.combatUntil) cl.inCombat = true;
      if (moving) { cl.moving = true; cl.sumFx += u.fx || 0; cl.sumFy += u.fy || 0; }
      if (u.kind === 'wolf_alpha') cl.hasAlpha = true;
    }
    // Ortalar kaydıkça birbirine giren kümeler tek rozette birleşir (rozetler üst üste binmesin)
    for (let i = 0; i < A.n; i++) for (let j = A.n - 1; j > i; j--) {
      const a = A[i], b = A[j], dx = a.cx - b.cx, dy = a.cy - b.cy;
      if (a.ownerId !== b.ownerId || dx * dx + dy * dy > dist2) continue;
      for (let k = 0; k < b.recs.length; k++) { a.recs.push(b.recs[k]); a.unitIds.push(b.unitIds[k]); }
      a.count += b.count; a.sumX += b.sumX; a.sumY += b.sumY; a.sumFx += b.sumFx; a.sumFy += b.sumFy; a.cx = a.sumX / a.count; a.cy = a.sumY / a.count;
      a.anySelected ||= b.anySelected; a.inCombat ||= b.inCombat; a.moving ||= b.moving; a.hasAlpha ||= b.hasAlpha;
      A.n--; A[j] = A[A.n]; A[A.n] = b;
    }
    // Kendi ordularımız ve büyük düşman orduları her zaman öncelikli gösterilsin
    const pr = (o) => (o.ownerId === store.myPlayerId ? 2 : o.isWild ? 0 : 1), spare = A.splice(A.n);
    A.sort((a, b) => pr(b) - pr(a) || b.count - a.count);
    for (const o of spare) A.push(o);
  },

  /** Uzak bakışta (kıta görünümü) askerlerin yerini tutan ordu rozetleri: kümeler burada kurulur, çizimi emir.js → _rozetler yapar */
  _updateStrategicArmyMarkers(camZoom, time) {
    const R = this._rozet || (this._rozet = { n: 0, L: null, ac: 0, kalk: 0 });
    this._armyMarkerHits.length = 0; R.n = 0; R.ac = 0;
    this._unitLod(camZoom);
    // Kalite kademesi düşükse askerler daha erken gizlenir (perf.js → birimZoom): rozet onların yerini tam opak alır
    const birimZoom = this.power?.q?.birimZoom ?? 0.11, sinir = Math.max(0.175, birimZoom), goster = camZoom < sinir;
    // Sınıra yaklaşırken kümeler görünmeden hazırlanır: askerler gizlendiği karede yerleri boş kalmaz
    if (store.mode !== 'playing' || camZoom >= sinir * 1.35) return;

    const clusterDist = Phaser.Math.Clamp(54 / Math.max(0.032, camZoom), 340, 940);
    // Kümeler saniyede 5 kez kurulur; aradaki karelerde yalnız rozetlerin yeri üyelerle birlikte kayar
    if (time - (this._armyAt ?? -1e9) > 200 || time < this._armyAt || Math.abs(clusterDist - this._armyDist) > clusterDist * 0.05) {
      this._armyAt = time; this._armyDist = clusterDist;
      this._clusterArmies(clusterDist * clusterDist, time);
    }
    if (!goster) return;

    const mScale = Phaser.Math.Clamp(0.95 / Math.max(0.024, camZoom), 4.8, 30), clusters = this._armies, v = this.cameras.main.worldView, pay = 34 * mScale;
    R.L = clusters; R.n = clusters.n; R.ac = camZoom < birimZoom ? 1 : Phaser.Math.Clamp((0.175 - camZoom) / 0.014, 0, 1);
    R.kalk = 14 + Phaser.Math.Clamp((camZoom - birimZoom) / 0.02, 0, 1) * 16;       // ekran pikseli: ucu ordunun üstünde durur, askerler görünürken başlarını da örtmez
    for (let i = 0; i < clusters.n; i++) {
      const cl = clusters[i];
      let sx = 0, sy = 0, live = 0;
      for (let j = 0; j < cl.recs.length; j++) {
        const u = cl.recs[j];
        if (this.unitSprites.get(u.id) !== u) continue;      // kümeden sonra öldü
        sx += u.curX; sy += u.curY; live++;
      }
      if (live) { cl.cx = sx / live; cl.cy = sy / live; }
      cl.ekranda = live > 0 && cl.cx > v.x - pay && cl.cx < v.right + pay && cl.cy > v.y - pay && cl.cy < v.bottom + pay;
      if (!cl.ekranda) continue;
      cl.hitR = (cl.isWild ? 20 : 25) * mScale; cl.kalk = R.kalk / camZoom;
      this._armyMarkerHits.push(cl);       // tıklama ve etiketler okur: { ownerId, cx, cy, hitR, kalk, ox, unitIds }
    }
    if (goster && (!this._lastStratLabelSync || time - this._lastStratLabelSync > 200)) {
      this._lastStratLabelSync = time;
      this._syncSlotLabels();
    }
  },
};
