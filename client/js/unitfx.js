// UnitArt – Blender atlaslarını yükler, her birlik/animasyon/yön için Phaser animasyonu kurar, eksik animasyona yedek seçer.
// Savaş efektleri scene/combat.js'te, çizim ve havuz altyapısı worldfx.js'tedir.
import { store } from './store.js';

// Eksik animasyon için yedek zinciri (eski sprite sayfaları sadece walk/attack içerir)
const FALLBACK = {
  run: 'walk', idle2: 'idle', idle3: 'idle', trapped: 'idle', graze: 'idle', idle: 'walk', work: 'attack', skill: 'attack', stun: 'idle', hurt: null, death: null,
};
// Yönler: front/back çapraz (her birlikte), side/down/up ek (savaşçılarda, çekirdek animasyonlar). Eksik yön yedeğe düşer.
const FACES = ['front', 'back', 'side', 'down', 'up'];
const FACE_FALLBACK = { side: 'front', down: 'front', up: 'back' };
const keys = new Map();   // tür → animasyon → yön → bulunan anahtar

export const UnitArt = {
  preload(scene) {
    for (const [key, u] of Object.entries(store.manifest.units)) {
      if (scene.hasTeamShader && key.endsWith('_red')) continue;   // takım rengi gölgelendiriciden: kopya doku gerekmez
      if (u.atlas) scene.load.atlas('u_' + key, u.atlas, u.json);
      else scene.load.spritesheet('u_' + key, u.file, { frameWidth: u.fw, frameHeight: u.fh });
    }
  },

  create(scene) {
    this.scene = scene;
    keys.clear();
    for (const [key, u] of Object.entries(store.manifest.units)) {
      if (!scene.textures.exists('u_' + key)) continue;
      if (u.atlas) {
        for (const [anim, m] of Object.entries(u.anims)) {
          for (const face of FACES) {
            const has = u.facings ? u.facings[face] : face === 'front' || face === 'back';
            if (!has || (Array.isArray(has) && !has.includes(anim))) continue;
            const frames = [];
            for (let i = 0; i < m.n; i++) frames.push({ key: 'u_' + key, frame: `${face[0]}_${m.start + i}` });
            scene.anims.create({ key: `${key}_${anim}_${face}`, frames, frameRate: m.fps, repeat: m.loop ? -1 : 0 });
          }
        }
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

  /**
   * Birimin hedefine bu karede alacağı yolun oranı. Yol, sıradaki pakete kadar sabit hızla alınır (left: units.js → _syncUnits);
   * üstel yaklaşma her pakette fırlayıp yavaşlıyor, ayak yerde kayıyordu.
   */
  glide(u, delta) {
    const left = u.left;
    u.left = left > delta ? left - delta : 0;
    return left > delta ? delta / left : 1;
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
};

// Atlı sınıfı: Atlı ve atlı kahramanlar (Baş Komutan)
const isKnight = (kind) => kind.startsWith('knight') || kind.startsWith('commander');
