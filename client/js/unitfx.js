// Birlik animasyonları ve savaş efektleri (modüler):
//   • UnitArt   – Blender atlaslarını yükler, her birlik/animasyon/yön için Phaser animasyonu kurar, eksik animasyona yedek seçer
//   • Brain     – birliğin o anki durumuna göre animasyon seçer (ölüm > sersem > güç > saldırı > acı > koşu/yürüyüş > bekleme çeşitleri)
//   • Fx        – kan damlaları ve birikintisi, kılıç izi, kılıç fırtınası halkası, hücum tozu, ok yağmuru, sersemleme yıldızları
import { iso, TW2, TH2 } from './iso.js';
import { store } from './store.js';

// Eksik animasyon için yedek zinciri (eski sprite sayfaları sadece walk/attack içerir)
const FALLBACK = {
  run: 'walk', idle2: 'idle', idle3: 'idle', trapped: 'idle', graze: 'idle', idle: 'walk', work: 'attack', skill: 'attack', stun: 'idle', hurt: null, death: null,
};
// Yönler: front/back çapraz (her birlikte), side/down/up ek (savaşçılarda, çekirdek animasyonlar). Eksik yön yedeğe düşer.
const FACES = ['front', 'back', 'side', 'down', 'up'];
const FACE_FALLBACK = { side: 'front', down: 'front', up: 'back' };

export const UnitArt = {
  preload(scene) {
    for (const [key, u] of Object.entries(store.manifest.units)) {
      if (u.atlas) scene.load.atlas('u_' + key, u.atlas, u.json);
      else scene.load.spritesheet('u_' + key, u.file, { frameWidth: u.fw, frameHeight: u.fh });
    }
  },

  create(scene) {
    this.scene = scene;
    for (const [key, u] of Object.entries(store.manifest.units)) {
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

  // Var olan animasyon anahtarı (yoksa yedeği); hiç yoksa null
  key(kind, anim, face) {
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

  // Animasyon normal hızda oynarken birimin yerdeki hızı (manifestten; ayak kaymasın diye adım hızı buna göre)
  speed(kind, anim) {
    const s = store.manifest.units[kind]?.speed;
    if (s && s[anim]) return s[anim];
    return anim === 'run' ? (isKnight(kind) ? 2.4 : 2.4) : isKnight(kind) ? 0.5 : 1.55;
  },

  meta(kind, anim) {
    return store.manifest.units[kind]?.anims?.[anim] || null;
  },
};

// Birlik türünden silah sınıfı
// Atlı sınıfı: Atlı ve atlı kahramanlar (Baş Komutan)
const isKnight = (kind) => kind.startsWith('knight') || kind.startsWith('commander');
const isSword = (kind) => kind.startsWith('soldier') || kind.startsWith('knight');

// ---------------------------------------------------------------- Brain: animasyon seçici
export const Brain = {
  init(u) {
    u.v = 0;
    u.idleT = 2 + Math.random() * 5;
    u.one = null; // bitene kadar sürecek tek seferlik animasyon: { name, prio }
    u.st = 0;
  },

  // Tek seferlik animasyon başlat (öncelik yüksekse araya girer)
  once(u, name, prio, face = null) {
    if (u.one && u.one.prio > prio) return false;
    if (face) u.face = face;
    const key = UnitArt.key(u.kind, name, u.face);
    if (!key || !key.includes(`_${name}_`)) return false;
    u.one = { name, prio };
    u.anim = key;
    u.spr.play({ key, repeat: 0 });
    u.spr.anims.timeScale = 1;
    u.spr.once('animationcomplete-' + key, () => {
      if (u.one && u.one.name === name) u.one = null;
      u.anim = '';
    });
    return true;
  },

  // Her karede: sürekli animasyonu seç
  tick(u, moved, dt) {
    u.v += (moved / Math.max(dt, 0.001) - u.v) * Math.min(1, dt * 8);
    if (u.dying) return;
    let name;
    let scale = 1;
    if (u.st === 1) {
      u.one = null;
      name = 'stun';
    } else if (u.one) {
      // bekleme çeşitleri (otlama, etrafa bakma) harekette ya da savaşta hemen kesilir
      if (u.one.prio === 0 && (u.atk || u.v > 0.25 || u.st)) u.one = null;
      else return;
    }
    else if (u.st === 3) {
      name = 'run';
      scale = 1.25;
    } else if (u.atk) name = 'attack';
    else if (u.v > 0.25) {
      const vw = UnitArt.speed(u.kind, 'walk');
      const vr = UnitArt.speed(u.kind, 'run');
      // yürüyüş/koşu eşiği iki hızın geometrik ortası; ufak dalgalanmada geçiş yapmasın diye gecikmeli
      const runAt = Math.sqrt(vw * vr) * (u.gait === 'run' ? 0.9 : 1.1);
      name = u.gait = u.v > runAt ? 'run' : 'walk';
      scale = Phaser.Math.Clamp(u.v / (name === 'run' ? vr : vw), 0.6, 1.6);
      u.idleT = 2 + Math.random() * 4;
    } else {
      name = 'idle';
      u.idleT -= dt;
      if (u.idleT <= 0) {
        u.idleT = 4 + Math.random() * 6;
        const variant = isKnight(u.kind) ? 'graze' : 'idle2';
        if (this.once(u, variant, 0)) return;
      }
    }
    const key = UnitArt.key(u.kind, name, u.face);
    if (!key) return;
    if (key !== u.anim) {
      u.anim = key;
      const n = UnitArt.scene.anims.get(key)?.frames.length || 4;
      u.spr.play({ key, startFrame: Math.floor(Math.random() * n) });
    }
    u.spr.anims.timeScale = scale;
    // Eski sayfalarda bekleme animasyonu yok: yürüyüşü durdur
    if (name === 'idle' && !key.includes('_idle_')) u.spr.anims.pause();
    else if (u.spr.anims.isPaused) u.spr.anims.resume();
  },
};

// ---------------------------------------------------------------- Fx: efektler
export class Fx {
  constructor(scene, wpt) {
    this.scene = scene;
    this.wpt = wpt;
    this.makeTextures();
    this.splats = [];
  }

  makeTextures() {
    const g = this.scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0xffffff, 1).fillCircle(4, 4, 4);
    g.generateTexture('drop', 8, 8);
    g.clear();
    // beş köşeli yıldız
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 3.2 : 8;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      pts.push({ x: 9 + r * Math.cos(a), y: 9 + r * Math.sin(a) });
    }
    g.fillStyle(0x6b4a00, 1).fillPoints(pts.map((p) => ({ x: p.x + 0.8, y: p.y + 0.8 })), true);
    g.fillStyle(0xffe066, 1).fillPoints(pts, true);
    g.fillStyle(0xfff6c8, 1).fillCircle(8, 8, 2);
    g.generateTexture('star', 18, 18);
    g.clear();
    // kılıç izi: kalınlaşan, uçlara doğru incelen hilal
    const cx = 32;
    const cy = 32;
    for (let i = 0; i < 24; i++) {
      const t = i / 23;
      const a0 = -1.25 + t * 2.5;
      const w = Math.sin(t * Math.PI);
      g.fillStyle(0xffffff, 0.25 + 0.75 * w);
      g.fillCircle(cx + Math.cos(a0) * 26, cy + Math.sin(a0) * 26, 0.6 + 3.2 * w);
    }
    g.generateTexture('slash', 64, 64);
    g.destroy();
  }

  // Göğüs hizasındaki dünya noktası
  chest(u, z = 16) {
    return { x: u.c.x, y: u.c.y - z };
  }

  // Kan damlaları: yukarı fışkırır, yerçekimiyle düşer; yere değdiği yerde küçük leke
  blood(u, amount = 1, dir = null) {
    const p = this.chest(u, isKnight(u.kind) ? 26 : 15);
    const n = Math.round(Phaser.Math.Clamp(5 + amount * 18, 4, 22));
    const base = dir === null ? -90 : (dir * 180) / Math.PI;
    const em = this.scene.add
      .particles(p.x, p.y, 'drop', {
        speed: { min: 40, max: 130 },
        angle: { min: base - 55, max: base + 55 },
        gravityY: 520,
        lifespan: { min: 320, max: 560 },
        scale: { min: 0.28, max: 0.62 },
        alpha: { start: 1, end: 0.7 },
        tint: [0x9c0d0d, 0x7a0606, 0xc21a14, 0x5c0303],
        emitting: false,
      })
      .setDepth(u.c.depth + 0.5);
    em.explode(n);
    this.scene.time.delayedCall(650, () => em.destroy());
    if (amount > 0.35) this.splat(u.off, u.cx, u.cy, 0.35 + amount * 0.4);
  }

  // Yerde kan birikintisi (iso elips kümesi); yavaşça büyür, sonra solar
  splat(off, gx, gy, size = 1) {
    const g = this.scene.add.graphics().setDepth(-8600);
    const p = this.wpt(off, gx, gy);
    g.setPosition(p.x, p.y);
    for (let i = 0; i < 6; i++) {
      const r = (6 + Math.random() * 9) * size;
      const ox = (Math.random() - 0.5) * 16 * size;
      const oy = (Math.random() - 0.5) * 8 * size;
      g.fillStyle(i < 2 ? 0x3d0505 : 0x6e0909, 0.55 + Math.random() * 0.3);
      g.fillEllipse(ox, oy, r * 2, r * (TH2 / TW2) * 2);
    }
    g.setScale(0.3);
    this.scene.tweens.add({ targets: g, scale: 1, duration: 700, ease: 'Cubic.easeOut' });
    this.scene.tweens.add({ targets: g, alpha: 0, delay: 9000, duration: 2500, onComplete: () => g.destroy() });
    this.splats.push(g);
    if (this.splats.length > 40) this.splats.shift().destroy();
  }

  // Ekran açısı: birliğin baktığı noktaya
  screenAngle(u) {
    const dx = u.fx - u.cx;
    const dy = u.fy - u.cy;
    return Math.atan2((dx + dy) * TH2, (dx - dy) * TW2);
  }

  // Kılıç izi: vuruş karesinde hedef yönünde parlak hilal
  slash(u, big = false) {
    const a = this.screenAngle(u);
    const r = isKnight(u.kind) ? 22 : 15;
    const p = this.chest(u, isKnight(u.kind) ? 30 : 16);
    const s = this.scene.add
      .image(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r * 0.7, 'slash')
      .setDepth(u.c.depth + 0.6)
      .setRotation(a)
      .setScale(big ? 0.75 : 0.5)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.95);
    if (Math.random() < 0.5) s.setFlipY(true);
    this.scene.tweens.add({ targets: s, alpha: 0, scale: s.scale * 1.35, rotation: a + (s.flipY ? -0.5 : 0.5), duration: 170, onComplete: () => s.destroy() });
  }

  // Kılıç Fırtınası: birliğin etrafında dönen çelik halka + toz
  whirl(u) {
    const p = this.wpt(u.off, u.cx, u.cy);
    const R = 1.35 * Math.SQRT2;
    const ring = this.scene.add.graphics().setDepth(u.c.depth + 0.4).setBlendMode(Phaser.BlendModes.ADD);
    ring.setPosition(p.x, p.y - 10);
    let t = 0;
    const draw = () => {
      ring.clear();
      for (let i = 0; i < 3; i++) {
        const a0 = t * 9 + (i * Math.PI * 2) / 3;
        ring.lineStyle(4 - i, 0xffffff, 0.8 - i * 0.2);
        ring.beginPath();
        for (let k = 0; k <= 10; k++) {
          const a = a0 + k * 0.12;
          const x = Math.cos(a) * R * TW2 * 0.75;
          const y = Math.sin(a) * R * TH2 * 0.75;
          if (k === 0) ring.moveTo(x, y);
          else ring.lineTo(x, y);
        }
        ring.strokePath();
      }
    };
    this.scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 520,
      onUpdate: (tw) => {
        t = tw.getValue();
        draw();
        ring.setAlpha(1 - t * t);
      },
      onComplete: () => ring.destroy(),
    });
    this.dust(u.off, u.cx, u.cy, 10, 1.2);
  }

  // Toz bulutu (zemine yakın)
  dust(off, gx, gy, n = 6, spread = 1) {
    const p = this.wpt(off, gx, gy);
    const em = this.scene.add
      .particles(p.x, p.y - 4, 'puff', {
        speed: { min: 15, max: 60 * spread },
        angle: { min: 180, max: 360 },
        lifespan: { min: 450, max: 800 },
        scale: { start: 0.18 * spread, end: 0.45 * spread },
        alpha: { start: 0.55, end: 0 },
        tint: [0xb59c78, 0x9c8664, 0xcdb894],
        emitting: false,
      })
      .setDepth(gx + gy - 0.2);
    em.explode(n);
    this.scene.time.delayedCall(900, () => em.destroy());
  }

  // Hücum çarpışması: büyük toz, kan, kamera sarsıntısı
  impact(u, target, shake) {
    if (target) {
      this.dust(target.off, target.cx, target.cy, 14, 1.6);
      this.blood(target, 0.9, this.screenAngle(u));
    }
    if (shake) this.scene.cameras.main.shake(160, 0.006);
  }

  // Ok Yağmuru: önce gökyüzüne birkaç ok, sonra hedef bölgeye çapraz düşen oklar; saplanıp bir süre kalırlar
  volley(u, off, gx, gy) {
    const S = this.scene;
    const from = this.wpt(off, u.cx, u.cy, 44);
    for (let i = 0; i < 4; i++) {
      S.time.delayedCall(420 + i * 40, () => {
        const a = S.add.image(from.x, from.y, 'arrow').setDepth(1500).setScale(0.6).setRotation(-Math.PI / 2 + (Math.random() - 0.5) * 0.4);
        S.tweens.add({ targets: a, y: from.y - 420, x: from.x + (Math.random() - 0.5) * 60, alpha: 0, duration: 380, ease: 'Quad.easeIn', onComplete: () => a.destroy() });
      });
    }
    for (let i = 0; i < 16; i++) {
      const r = Math.sqrt(Math.random()) * 1.4;
      const th = Math.random() * Math.PI * 2;
      const tx = gx + Math.cos(th) * r;
      const ty = gy + Math.sin(th) * r;
      const to = this.wpt(off, tx, ty);
      const delay = 820 + Math.random() * 380;
      S.time.delayedCall(delay, () => {
        const sx = to.x - 70;
        const sy = to.y - 340;
        const a = S.add.image(sx, sy, 'arrow').setDepth(2000).setScale(0.65).setRotation(Math.atan2(to.y - sy, to.x - sx));
        S.tweens.add({
          targets: a,
          x: to.x,
          y: to.y,
          duration: 240,
          ease: 'Quad.easeIn',
          onComplete: () => {
            a.setDepth(tx + ty - 0.1).setScale(0.5);
            a.x -= 4;
            a.y -= 6;
            if (Math.random() < 0.4) this.dust(off, tx, ty, 2, 0.5);
            S.tweens.add({ targets: a, alpha: 0, delay: 1400, duration: 600, onComplete: () => a.destroy() });
          },
        });
      });
    }
  }

  // Sersemleme yıldızları: baş üstünde dönen üç yıldız (birliğin kabına eklenir)
  stars(u, on) {
    if (on && !u.starG) {
      u.starG = [0, 1, 2].map(() => this.scene.add.image(0, 0, 'star').setScale(0.55));
      u.starT = Math.random() * 6;
      for (const s of u.starG) u.c.add(s);
    } else if (!on && u.starG) {
      for (const s of u.starG) s.destroy();
      u.starG = null;
    }
  }

  tickStars(u, dt) {
    if (!u.starG) return;
    u.starT += dt * 5;
    const top = -u.h + (isKnight(u.kind) ? 0 : 4);
    u.starG.forEach((s, i) => {
      const a = u.starT + (i * Math.PI * 2) / 3;
      s.setPosition(Math.cos(a) * 11, top + Math.sin(a) * 4);
      s.setDepth(Math.sin(a));
      s.setAlpha(0.65 + 0.35 * Math.sin(a));
    });
  }
}

export { isKnight, isSword };
