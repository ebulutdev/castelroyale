// UnitArt – Blender atlaslarını yükler, her birlik/animasyon/yön için Phaser animasyonu kurar, eksik animasyona yedek seçer.
// Savaş efektleri scene/combat.js'te, çizim ve havuz altyapısı worldfx.js'tedir.
import { store, IS_MOBILE } from './store.js';

// Eksik animasyon için yedek zinciri (eski sprite sayfaları sadece walk/attack içerir)
const FALLBACK = {
  run: 'walk', trot: 'run', hurt2: 'hurt', attackrun: 'attack', idle2: 'idle', idle3: 'idle', trapped: 'idle', graze: 'idle', idle: 'walk', work: 'attack', skill: 'attack', attack_f: 'attack', attack_b: 'attack', attack_l: 'attack', attack_r: 'attack', slam: 'skill', throw: 'skill', raise: 'skill', stun: 'idle', hurt: null, death: null,
};
// Yönler: front/back çapraz (her birlikte), side/down/up ek (savaşçılarda, çekirdek animasyonlar). Eksik yön yedeğe düşer.
const FACES = ['front', 'back', 'side', 'down', 'up'];
const FACE_FALLBACK = { side: 'front', down: 'front', up: 'back' };
const keys = new Map();   // tür → animasyon → yön → bulunan anahtar
const clips = new Map();  // tür:klip → kare kare oynatılan yetenek klibi (UnitArt.clip)
const yetiler = new Map();
const oynak = new Map();  // canlandırma anahtarı → kareleri hazır klip (UnitArt.klip)
const TUTUN = 20, TUTUNAN = { soldier: 1, paladin: 1, knight: 1 };      // yerinde vuran asker sunucudaki yerinden bu kadar (px, 0,3 m) uzaklaşmadan ayağını kaldırmaz (komutan gözünde: fp/units.js)
const TAU = 65, TAU_KALK = 105;      // ms: hız bu sürede oturur (kalkışta daha ağır); kalkış ve duruş yaylanır, sabit yürüyüşte gecikme olmaz

let yayD = -1, yay = 0, yayK = 0;        // bu karenin yay payları (kare başına bir kez hesaplanır)

export const UnitArt = {
  preload(scene) {
    for (const [key, u] of Object.entries(store.manifest.units)) {
      if (scene.hasTeamShader && key.endsWith('_red')) continue;   // takım rengi gölgelendiriciden: kopya doku gerekmez
      if (u.atlas) scene.load.atlas('u_' + key, u.atlas, u.json);
      else scene.load.spritesheet('u_' + key, u.file, { frameWidth: u.fw, frameHeight: u.fh });
      // İkinci sayfa (art/units/paket.py → EK): kalkış, duruş, tempo gibi ek klipler. Telefonda inmez, o klipler yedeğine düşer
      if (u.ek?.atlas && !IS_MOBILE) scene.load.atlas('u_' + key + '_ek', u.ek.atlas, u.ek.json);
    }
  },

  create(scene) {
    this.scene = scene;
    keys.clear(); clips.clear(); oynak.clear(); yetiler.clear();
    for (const [key, u] of Object.entries(store.manifest.units)) {
      if (!scene.textures.exists('u_' + key)) continue;
      if (u.atlas) {
        for (const [anim, m] of Object.entries(u.anims)) if (!m.adim) this._klipKur(scene, key, u, anim, m, m.ek ? '_ek' : '');
      } else {
        for (const [anim, [a, b]] of Object.entries(u.anims)) {
          scene.anims.create({
            key: `${key}_${anim}`,
            frames: scene.anims.generateFrameNumbers('u_' + key, { start: a, end: b }),
            frameRate: anim.startsWith('attack') ? 9 : 11,
            repeat: -1,
          });
        }
      }
    }
  },

  _klipKur(scene, key, u, anim, m, sayfa) {
    const doku = 'u_' + key + sayfa;
    if (sayfa && !scene.textures.exists(doku)) return;
    for (const face of FACES) {
      const has = u.facings ? u.facings[face] : face === 'front' || face === 'back', ad = `${key}_${anim}_${face}`;
      if (!has || (Array.isArray(has) && !has.includes(anim)) || scene.anims.exists(ad)) continue;
      const frames = [];
      for (let i = 0; i < m.n; i++) frames.push({ key: doku, frame: `${face[0]}_${m.start + i}` });
      scene.anims.create({ key: ad, frames, frameRate: m.fps, repeat: m.loop ? -1 : 0 });
    }
  },

  /** Üçüncü sayfa (art/units/paket.py → ADIM_KL): itilirken vuruş. Açılışı uzatmasın diye maç başladıktan sonra iner; gelene kadar vuruş yerinde oynar */
  adimlar(scene, indi) {
    if (IS_MOBILE) return;
    const kur = (key, u) => { for (const [a, m] of Object.entries(u.anims)) if (m.adim) this._klipKur(scene, key, u, a, m, '_adim'); this.yeti(key).adimli = true; }, L = scene.load, bekle = new Map();
    for (const [key, u] of Object.entries(store.manifest.units)) {
      if (!u.adim?.atlas || (scene.hasTeamShader && key.endsWith('_red'))) continue;
      const doku = 'u_' + key + '_adim';
      if (scene.textures.exists(doku)) kur(key, u); else { bekle.set(doku, [key, u]); L.atlas(doku, u.adim.atlas, u.adim.json); }
    }
    if (!bekle.size) return;
    const bitti = () => {
      for (const [doku, [key, u]] of bekle) if (scene.textures.exists(doku)) { bekle.delete(doku); kur(key, u); }
      indi();
    };
    L.once('complete', bitti);
    if (!L.isLoading()) L.start();
  },

  firstFrame(kind) {
    return store.manifest.units[kind]?.atlas ? 'f_0' : 0;
  },

  // Var olan animasyon anahtarı (yoksa yedeği); hiç yoksa null. Her birim için her karede sorulur: sonuç saklanır, yazı birleştirilmez
  key(kind, anim, face) {
    let byAnim = keys.get(kind);
    if (!byAnim) keys.set(kind, (byAnim = new Map()));
    let byFace = byAnim.get(anim);
    if (!byFace) byAnim.set(anim, (byFace = new Map()));
    let k = byFace.get(face);
    if (k === undefined) { k = this._find(kind, anim, face); if (k) byFace.set(face, k); }   // bulunamayan saklanmaz: atlas sonradan gelebilir
    return k;
  },

  _find(kind, anim, face) {
    for (let fc = face || 'front'; fc; fc = FACE_FALLBACK[fc]) {
      let a = anim;
      while (a) {
        const k = `${kind}_${a}_${fc}`;
        if (this.scene.anims.exists(k)) return k;
        a = FALLBACK[a];
      }
    }
    return null;
  },

  // Yansıtma: Phaser flipX dokuyu ortadan çevirir; ayak noktası ortada olmadığından orijini de aynalamak gerekir,
  // yoksa her yön değişiminde sprite yana sıçrar.
  flip(spr, flip) {
    if (spr.flipX === flip && spr._ox !== undefined) return;
    if (spr._ox === undefined) { spr._ox = spr.originX; spr._oy = spr.originY; }
    spr.setFlipX(flip);
    spr.setOrigin(flip ? 1 - spr._ox : spr._ox, spr._oy);
  },

  /** Türün neyi var: ek klipler (yedeğe düşmeden, en az çapraz yönlerde), adım hızları ve eşikleri. Birimin kaydında durur */
  yeti(kind) {
    let y = yetiler.get(kind);
    if (y) return y;
    const var_ = (a) => this.key(kind, a, 'front')?.endsWith(`_${a}_front`) || false, tempo = var_('trot');
    const walk = this.speed(kind, 'walk'), run = this.speed(kind, 'run'), trot = tempo ? this.speed(kind, 'trot') : run;
    y = { start: var_('start'), stop: var_('stop'), attackrun: var_('attackrun'), block: var_('block'), hurt2: var_('hurt2'), adimli: false, tempo, walk, trot, run,
      kos: Math.sqrt(trot * run) * 1.12, kosEn: Math.sqrt(walk * run) * 1.12, tempoda: Math.sqrt(walk * trot) * 1.12, dort: isKnight(kind) || kind.startsWith('wolf') };
    if (!tempo) y.kos = y.kosEn;
    yetiler.set(kind, y);
    return y;
  },

  /** Kareleri hazır klip: { ad, yon, key, n, sn: süresi, hit: vuruşun evresi, yol: kare başında alınmış yol (m) ya da null, kare: [Phaser karesi] }; yoksa null. Birimin karesini scene/units.js yazar */
  klip(kind, anim, face) {
    const key = this.key(kind, anim, face);
    if (!key) return null;
    let k = oynak.get(key);
    if (!k) {
      const A = this.scene.anims.get(key), son = key.lastIndexOf('_'), ad = key.slice(kind.length + 1, son), m = this.meta(kind, ad), n = A.frames.length;
      oynak.set(key, (k = { ad, yon: key.slice(son + 1), key, n, sn: n / A.frameRate, hit: (m?.hit ?? n >> 1) / n, yol: m?.yol || null, kare: A.frames.map((f) => f.frame) }));
    }
    return k;
  },

  /** Kareyi doğrudan yazar: bir türün kareleri aynı tuvaldedir, boyut ve orijin yeniden hesaplanmaz */
  yaz(spr, f) {
    if (spr.frame === f) return;
    spr.texture = f.texture; spr.frame = f;
  },

  /**
   * Birimi hedefine yürütür. Yol, sıradaki pakete kadar sabit hızla alınır (left: units.js → _syncUnits); hız yaylıdır (TAU):
   * asker bir karede fırlamaz, bir karede çakılmaz. ivme: istenen hızın şimdikinden farkı (ekran yatayında, px/ms) — gövdenin yatması.
   */
  yuru(u, dx, dy, dist, delta) {
    const left = u.left;
    u.left = left > delta ? left - delta : 0;
    if (dist < 0.4 || dist > 900) {                  // vardı ya da ışınlandı
      u.curX = u.targetX; u.curY = u.targetY; u.hx = u.hy = u.ist = u.ivme = u.kal = 0;
      return;
    }
    if (delta !== yayD) { yayD = delta; yay = 1 - Math.exp(-delta / TAU); yayK = 1 - Math.exp(-delta / TAU_KALK); }
    if ((u.state === 'attack' || u.state === 'hurt') && TUTUNAN[u.kind]) {      // kalabalığın titreten itişi süzülür: arası açılınca yerine gelir
      const uz = u.kal = Math.sqrt(dx * dx + dy * dy * 2), a = uz > TUTUN ? uz - TUTUN : 0, v = u.ist = (Math.min(7, uz) + a * (4 + a * 0.06)) / 1000;
      u.ivme = 0; u.hx += (dx / uz * v - u.hx) * yay; u.hy += (dy / uz * v - u.hy) * yay;
      u.curX += u.hx * delta; u.curY += u.hy * delta;
      return;
    }
    const T = left > 45 ? left : 45, ix = dx / T, iy = dy / T, k = u.tek === 'start' ? yayK : yay;
    u.kal = Math.sqrt(dx * dx + dy * dy * 2);        // hedefe kalan yer yolu (px)
    u.ist = Math.sqrt(ix * ix + iy * iy * 2);        // istenen yer hızı (px/ms): kalkışta koşuya mı yürüyüşe mi geçileceği buradan bilinir
    u.ivme = ix - u.hx;
    u.hx += (ix - u.hx) * k; u.hy += (iy - u.hy) * k;
    const sx = u.hx * delta, sy = u.hy * delta;
    if (sx * dx + sy * dy >= dist * dist) { u.curX = u.targetX; u.curY = u.targetY; } else { u.curX += sx; u.curY += sy; }
  },

  /** Klip değişiminde önceki kare kısa süre üstte erir: aynı nesne, aynı doku hattı, ek çizim çağrısı yok. Yalnız yakın bakışta ve yüksek kademede çağrılır */
  erit(spr, ms) {
    if (spr.renderWebGL === eriyenCiz) { if (spr._erSon - spr.scene.time.now > ms * 0.5) return; } else if (Object.prototype.hasOwnProperty.call(spr, 'renderWebGL') && spr.renderWebGL !== duzCiz()) return;      // vuruş parıltısı sürüyor
    spr._erKare = spr.frame; spr._erFlip = spr.flipX; spr._erSon = spr.scene.time.now + ms; spr._erSur = ms;
    spr.renderWebGL = eriyenCiz;
  },

  // Animasyon normal hızda oynarken birimin yerdeki hızı (manifestten; ayak kaymasın diye adım hızı buna göre)
  speed(kind, anim) {
    const s = store.manifest.units[kind]?.speed;
    if (s && s[anim]) return s[anim];
    return anim === 'run' ? 2.4 : isKnight(kind) ? 0.5 : 1.55;
  },

  meta(kind, anim) {
    return store.manifest.units[kind]?.anims?.[anim] || null;
  },

  /**
   * Yetenek klibi: { seq: oynatma sırasındaki kareler, ms: her birinin süresi, hit: vuruşun sıradaki yeri, h0, h1: hazırlığın bekleme yeri,
   *   prep: beklemeye kadarki süre, drop: beklemeden vuruşa inen süre, names: { front, back, side } → atlas kareleri }
   * Klip ya da yönü atlasta yoksa skill'e, side öne düşer. Hiçbiri yoksa null
   */
  clip(kind, name) {
    const id = kind + ':' + name, old = clips.get(id);
    if (old !== undefined) return old;
    const u = store.manifest.units[kind], anim = u?.anims?.[name] ? name : 'skill', m = u?.anims?.[anim];
    let c = null;
    if (m && u.atlas) {
      const seq = [], ms = [], hit = m.hit ?? m.n >> 1;
      if (m.seq) for (let i = 0; i < m.seq.length; i += 2) { seq.push(m.seq[i]); ms.push(m.seq[i + 1]); }
      else for (let i = 0; i < m.n; i++) { seq.push(i); ms.push(1000 / m.fps); }
      const at = seq.indexOf(hit), h0 = m.hold ? m.hold[0] : Math.max(0, hit - 1), h1 = m.hold ? m.hold[1] : h0;
      let prep = 0, drop = 0;
      for (let i = 0; i < h0; i++) prep += ms[i];
      for (let i = h1 + 1; i < at; i++) drop += ms[i];
      const row = (face) => {
        const has = u.facings ? u.facings[face] : face !== 'side';
        return has && (!Array.isArray(has) || has.includes(anim)) ? seq.map((f) => `${face[0]}_${m.start + f}`) : null;
      };
      const front = row('front'), back = row('back') || front;
      c = { seq, ms, hit: at, h0, h1, prep, drop, names: { front, back, side: row('side') || front } };
    }
    clips.set(id, c);
    return c;
  },
};

const duzCiz = () => Phaser.GameObjects.Sprite.prototype.renderWebGL;
function eriyenCiz(R, s, cam, ust) {
  const k = (s._erSon - s.scene.time.now) / s._erSur, ciz = duzCiz();
  ciz(R, s, cam, ust);
  if (!(k > 0) || s._erFlip !== s.flipX) { if (s.renderWebGL === eriyenCiz) s.renderWebGL = ciz; else s._asilCiz = ciz; s._erKare = null; return; }
  const f = s.frame, t = s.texture, A = s._alphaTL, B = s._alphaTR, C = s._alphaBL, D = s._alphaBR, g = k * 0.8;
  s.frame = s._erKare; s.texture = s._erKare.texture;
  s._alphaTL = A * g; s._alphaTR = B * g; s._alphaBL = C * g; s._alphaBR = D * g;
  ciz(R, s, cam, ust);
  s.frame = f; s.texture = t; s._alphaTL = A; s._alphaTR = B; s._alphaBL = C; s._alphaBR = D;
}

// Atlı sınıfı: Atlı ve atlı kahramanlar (Baş Komutan)
const isKnight = (kind) => kind.startsWith('knight') || kind.startsWith('commander');
