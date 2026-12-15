// Dünya efektleri (GPU dostu):
//   • RiverPipeline – nehir dokusunda akan su: suyu renginden tanır (mavi > kırmızı/yeşil), dalga kırılması,
//                     kıyıda köpük, güneş parıltısı. Ek doku/atlas yok, CPU maliyeti yok.
//   • Foliage       – Blender'da render edilmiş çimen öbekleri: rüzgâr dalgası + yanından geçen birimden uzağa eğilme;
//                     ekran dışındakiler hesaplanmaz, üstüne yapı kurulan hücrelerdekiler gizlenir.
//   • hitStop       – vuruş karesinde yalnız vuran ve vurulan birimin animasyonu birkaç ms donar (ağ senkronunu bozmaz).
import { store, IS_MOBILE } from './store.js';

const RIVER_FRAG = `
precision mediump float;
uniform sampler2D uMainSampler;
uniform sampler2D uNormalSampler;
uniform float uTime;
uniform vec2 uTexel;
uniform float uSnow;
uniform float uThaw;
uniform float uWinter;
uniform float uWetness;
uniform float uWarmth;
uniform float uAutumn;
varying vec2 outTexCoord;

float hash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float waterOf(vec4 c) {
  return smoothstep(0.18, 0.26, c.b - c.r)
       * smoothstep(0.11, 0.17, c.g - c.r)
       * smoothstep(0.34, 0.26, c.r);
}

void main() {
  vec4 base = texture2D(uMainSampler, outTexCoord);
  if (base.a < 0.004) { gl_FragColor = vec4(0.0); return; }
  float w = waterOf(base);
  vec2 px = outTexCoord / uTexel;
  float t = uTime;

  if (w < 0.01) {
    // Köprüler, taş kemerler, kıyı kayaları, ağaçlar ve kıyı çimleri: zeminle %100 uyumlu 4 mevsim geçişi + kar!
    vec3 rgb = base.rgb;
    float grassM = smoothstep(0.015, 0.12, base.g - max(base.r, base.b) * 0.86);
    if (uWarmth > 0.01 && grassM > 0.01) {
      // Yaz: kıyı çimlerini sıcak altın-zeytin yaz çayırına kaydır (sıfır dikiş!)
      vec3 sumCol = vec3(rgb.g * 1.06 + 0.04, rgb.g * 1.02 + 0.01, rgb.b * 0.72);
      rgb = mix(rgb, sumCol, grassM * uWarmth * 0.78);
    }
    if (uAutumn > 0.01 && grassM > 0.01) {
      // Sonbahar: kıyı çimlerini yanık kehribar-kızıla kaydır
      vec3 autCol = vec3(rgb.g * 1.24 + 0.06, rgb.g * 0.64 + 0.02, rgb.b * 0.30);
      rgb = mix(rgb, autCol, grassM * uAutumn * 0.88);
    }
    if (uSnow > 0.015 || uWinter > 0.01) {
      vec4 nSample = texture2D(uNormalSampler, outTexCoord);
      float nz = (nSample.b / max(nSample.a, 0.004)) * 2.0 - 1.0;
      float upSlope = smoothstep(0.24, 0.72, nz);
      float fn = noise(px * 0.045) * 0.65 + noise(px * 0.13) * 0.35;
      float snowStruct = clamp(uSnow - uThaw * 0.20, 0.0, 1.0);
      float th = mix(0.86, 0.16, snowStruct);
      float structCov = smoothstep(th, th + 0.30, upSlope + (fn - 0.36) * 0.38) * smoothstep(0.0, 0.22, snowStruct);

      // Kıyı çimleri + gölgeli koyu kıyı otları: zemin dokusunun kış/bahar durumuna (uWinter + uThaw) %100 kilitli!
      // Kış başında zemin ground_winter.webp ile aynı hızda beyazlar; bahar erimesinde zeminle eşzamanlı yeşerir (0 dikiş!).
      float darkBankGrass = smoothstep(0.004, 0.085, base.g - base.b * 0.88) * smoothstep(0.48, 0.16, base.r);
      float anyGrass = max(grassM, darkBankGrass);
      float marginMask = smoothstep(0.98, 0.45, base.a);
      float bankMask = max(anyGrass, marginMask * 0.92);
      float thawSnow = smoothstep(0.24, 0.85, uSnow) * (1.0 - uThaw * 0.58);
      float bankSnowAmt = clamp(max(uWinter * 0.96, thawSnow), 0.0, 1.0);
      float grassSnow = bankMask * bankSnowAmt * (0.90 + 0.10 * fn);

      // Orijinal Cycles AO/gölge derinliğini koruyarak ground_winter.webp (AgX) tonuna kalibre et!
      float baseLuma = dot(rgb, vec3(0.299, 0.587, 0.114));
      float structAO = clamp(baseLuma * 0.85 + 0.54, 0.54, 1.02);
      vec3 bankSnowCol = mix(vec3(0.68, 0.77, 0.88), vec3(0.87, 0.92, 0.97), clamp(0.40 + fn * 0.60, 0.0, 1.0));
      vec3 structSnowCol = mix(vec3(0.62, 0.72, 0.85), vec3(0.88, 0.93, 0.98), smoothstep(0.28, 0.88, nz)) * structAO;
      float isBank = smoothstep(0.15, 0.55, bankMask);
      vec3 snowCol = mix(structSnowCol, bankSnowCol, isBank);
      float cov = max(structCov * 0.80, grassSnow * 0.94);
      rgb = mix(rgb, snowCol, clamp(cov, 0.0, 0.94));
    }
    if (uWetness > 0.02) {
      rgb *= (1.0 - uWetness * 0.14);
    }
    gl_FragColor = vec4(rgb * base.a, base.a);
    return;
  }

  vec2 p = px / vec2(46.0, 14.0);
  float flowSpd = mix(1.0, 0.38, uSnow); // Kışın buzlanan akıntı ağırlaşır
  float n1 = noise(p + vec2(-t * 0.55 * flowSpd, 0.0));
  float n2 = noise(p * 2.1 + vec2(-t * 0.95 * flowSpd, t * 0.12) + 4.2);
  float rip = (n1 * 0.6 + n2 * 0.4) - 0.5;
  vec2 uv = outTexCoord + vec2(rip * 3.0, rip * 1.4) * uTexel;
  vec4 refr = texture2D(uMainSampler, uv);
  vec4 col = mix(base, refr, waterOf(refr));

  float up = waterOf(texture2D(uMainSampler, outTexCoord + vec2(0.0, -5.0) * uTexel));
  float dn = waterOf(texture2D(uMainSampler, outTexCoord + vec2(0.0, 5.0) * uTexel));
  float shore = 1.0 - min(up, dn);
  float n3 = noise(px / vec2(9.0, 4.0) + vec2(-t * 1.4 * flowSpd, 0.0));
  float foam = shore * smoothstep(0.62, 0.85, n3 * 0.7 + n1 * 0.35 + 0.1 * sin(t * 2.0 + px.x * 0.05));
  float spec = smoothstep(0.86, 0.97, n3 * 0.6 + n2 * 0.5);

  // Mevsimsel su tepkisi: Yaz altın pırıltı, Yağmur damla halkaları, Kış buzlu fiyort & kıyı buzlanması
  float rainRip = uWetness > 0.01 ? (uWetness * smoothstep(0.76, 0.95, noise(px / vec2(7.0, 4.0) + vec2(t * 2.8, -t * 3.4))) * 0.24) : 0.0;
  float iceShore = uSnow > 0.01 ? (uSnow * shore * smoothstep(0.28, 0.78, n1 * 0.55 + n2 * 0.45)) : 0.0;
  vec3 tint = mix(vec3(1.0), vec3(0.84, 0.94, 1.08), uSnow * 0.75);
  tint = mix(tint, vec3(1.06, 1.03, 0.92), uWarmth * 0.45);
  vec3 rgb = col.rgb * tint * (0.94 + 0.12 * rip)
           + foam * vec3(0.38, 0.43, 0.46)
           + spec * mix(vec3(0.22, 0.21, 0.17), vec3(0.30, 0.26, 0.16), uWarmth)
           + rainRip * vec3(0.70, 0.82, 0.94);
  rgb = mix(rgb, vec3(0.78, 0.89, 0.98), clamp(iceShore * 0.78, 0.0, 0.82));
  vec3 finalRgb = mix(base.rgb, rgb, w);
  gl_FragColor = vec4(finalRgb * base.a, base.a);
}
`;

export class RiverPipeline extends Phaser.Renderer.WebGL.Pipelines.SinglePipeline {
  constructor(game) {
    super({ game, fragShader: RIVER_FRAG });
    this.texel = [1 / 2048, 1 / 256];
    this.normalGlTex = null;
    this.snow = 0;
    this.thaw = 0;
    this.winter = 0;
    this.wetness = 0;
    this.warmth = 0;
    this.autumn = 0;
  }
  setClimate(snow, wetness, warmth, autumn = 0, winter = 0, thaw = 0) {
    this.snow = snow;
    this.thaw = thaw;
    this.winter = winter;
    this.wetness = wetness;
    this.warmth = warmth;
    this.autumn = autumn;
  }
  onBind(gameObject) {
    const gl = this.gl;
    this.set1i('uNormalSampler', 1);
    const nTex = this.normalGlTex || gameObject?.texture?.source?.[0]?.glTexture?.webGLTexture;
    if (nTex) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, nTex);
      gl.activeTexture(gl.TEXTURE0);
    }
    this.set1f('uTime', this.game.loop.time * 0.001);
    this.set2f('uTexel', this.texel[0], this.texel[1]);
    this.set1f('uSnow', this.snow);
    this.set1f('uThaw', this.thaw);
    this.set1f('uWinter', this.winter);
    this.set1f('uWetness', this.wetness);
    this.set1f('uWarmth', this.warmth);
    this.set1f('uAutumn', this.autumn);
  }
}

/** Nehir görüntüsüne akış + mevsim/buz/kar shader'ını bağlar (WebGL değilse dokunmaz). */
export function attachRiver(scene, img) {
  const r = scene.renderer;
  if (!r.pipelines) return;
  if (!r.pipelines.has('River')) r.pipelines.add('River', new RiverPipeline(scene.game));
  const pipe = r.pipelines.get('River');
  const src = img.texture.source[0];
  pipe.texel = [1 / src.width, 1 / src.height];
  if (scene.textures.exists('river_n')) {
    pipe.normalGlTex = scene.textures.get('river_n')?.source?.[0]?.glTexture?.webGLTexture || null;
  }
  img.setPipeline('River');
}

// ---------------------------------------------------------------- çimen öbekleri (donanım-gruplamalı MultiPipeline!)
const TUFT_PER_WORLD = IS_MOBILE ? 120 : 220;

export class Foliage {
  constructor(scene, wpt) {
    this.scene = scene;
    this.wpt = wpt;
    this.tufts = [];
    this.byWorld = { own: [], enemy: [], arena: [] };
    this.activeWorlds = ['own', 'enemy'];
    this.sigs = {};
    this._tintKey = '';
    this._frameTick = 0;
    this.stepModulo = IS_MOBILE ? 2 : 1;
  }

  /** Bir dünyaya öbek serper. sample(gx, gy) → zeminde çimen var mı (zemin dokusunun renginden). */
  scatter(world, off, area, sample, seed = 1) {
    // world: yapı katmanının dünya adı (own/enemy/arena), off: dünya ofseti (birimler aynı ofsetle eşleşir)
    const names = store.manifest.tufts || [];
    if (!names.length) return;
    let s = seed * 9301 + 49297;
    const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    let tries = 0;
    let made = 0;
    const bucket = this.byWorld[world] || (this.byWorld[world] = []);
    while (made < TUFT_PER_WORLD && tries++ < TUFT_PER_WORLD * 8) {
      const gx = area.x0 + rnd() * (area.x1 - area.x0);
      const gy = area.y0 + rnd() * (area.y1 - area.y0);
      if (area.skip && area.skip(gx, gy)) continue;
      if (!sample(gx, gy)) continue;
      // öbekler kümelenir: çayır yamaları
      const cluster = 1 + Math.floor(rnd() * 3);
      for (let k = 0; k < cluster && made < TUFT_PER_WORLD; k++) {
        const x = gx + (rnd() - 0.5) * 0.5;
        const y = gy + (rnd() - 0.5) * 0.5;
        const name = names[Math.floor(rnd() * names.length)];
        const sp = store.manifest.sprites[name];
        const p = this.wpt(off, x, y);
        // Çimen öbekleri varsayılan MultiPipeline üzerinde kalır → 260 ayrı WebGL flush yerine tek batch!
        const img = this.scene.add.image(p.x, p.y, name).setOrigin(sp.ax / sp.w, sp.ay / sp.h).setScale((0.8 + rnd() * 0.45) / sp.k).setDepth(x + y - 0.05);
        if (rnd() < 0.5) img.setFlipX(true);
        const rec = { img, world, off, gx: x, gy: y, phase: x * 0.9 + y * 0.6, bend: 0, hidden: false };
        this.tufts.push(rec);
        bucket.push(rec);
        made++;
      }
    }
  }

  /** Aktif olmayan dünyanın çimen öbeklerini gizler (GPU & CPU tarama tasarrufu). */
  setActiveWorld(mode) {
    const showBase = mode !== 'arena' && mode !== 'cine';
    const showArena = mode === 'arena' || mode === 'cine' || mode === 'split';
    this.activeWorlds = [];
    if (showBase) this.activeWorlds.push('own', 'enemy');
    if (showArena) this.activeWorlds.push('arena');
    for (const [w, list] of Object.entries(this.byWorld)) {
      const worldOn = w === 'arena' ? showArena : showBase;
      for (let i = 0; i < list.length; i++) {
        const g = list[i];
        const vis = worldOn && !g.hidden;
        if (g.img.visible !== vis) g.img.setVisible(vis);
      }
    }
  }

  /** Tek-batch sıfır shader maliyetli mevsim renk uyumu (ilkbahar/yaz/sonbahar/kış karı). */
  applyClimateTint(snow, autumn, summer) {
    const qs = Math.round(snow * 25);
    const qa = Math.round(autumn * 25);
    const qu = Math.round(summer * 25);
    const key = `${qs}_${qa}_${qu}`;
    if (key === this._tintKey) return;
    this._tintKey = key;

    // Taban renk: ilkbahar beyaz → yaz hafif sıcak altın → sonbahar kehribar → kış buz-kar beyazı
    let r = 255;
    let g = 255;
    let b = 255;
    if (summer > 0.02) {
      r = Math.round(r + (248 - r) * summer * 0.45);
      g = Math.round(g + (242 - g) * summer * 0.45);
      b = Math.round(b + (214 - b) * summer * 0.55);
    }
    if (autumn > 0.02) {
      r = Math.round(r + (236 - r) * autumn * 0.72);
      g = Math.round(g + (166 - g) * autumn * 0.72);
      b = Math.round(b + (96 - b) * autumn * 0.78);
    }
    if (snow > 0.02) {
      const k = Math.min(1, snow * 1.05);
      r = Math.round(r + (228 - r) * k);
      g = Math.round(g + (238 - g) * k);
      b = Math.round(b + (249 - b) * k);
    }
    const tint = (r << 16) | (g << 8) | b;
    const alpha = 1 - snow * 0.24;
    const useTint = tint !== 0xffffff;
    for (let i = 0; i < this.tufts.length; i++) {
      const img = this.tufts[i].img;
      if (useTint) img.setTint(tint);
      else img.clearTint();
      img.setAlpha(alpha);
    }
  }

  /** Yapı kurulan hücrelerdeki öbekleri gizler (yalnız o dünyanın yapı imzası değişince). */
  syncBuildings(worlds) {
    for (const [name, w] of Object.entries(worlds)) {
      if (this.sigs[name] === w.sig) continue;
      this.sigs[name] = w.sig;
      const cells = [...(w.cells || new Map()).keys()].map((k) => k.split(',').map(Number));
      const list = this.byWorld[name] || [];
      const worldOn = this.activeWorlds.includes(name);
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        t.hidden = cells.some(([x, y]) => Math.abs(t.gx - x) < 0.75 && Math.abs(t.gy - y) < 0.75);
        t.img.setVisible(worldOn && !t.hidden);
      }
    }
  }

  update(timeMs, dt, unitsMap, cams) {
    // Mobilde ve termal tasarruf kademelerinde rüzgâr salınımı uyarlanabilir hızda güncellenir
    const mod = Math.max(1, this.stepModulo || 1);
    if (mod > 1 && (++this._frameTick % mod) !== 0) return;
    const effDt = dt * mod;
    const t = timeMs * 0.0016;
    const k = Math.min(1, effDt * 10);
    const hasUnits = unitsMap && unitsMap.size > 0;

    for (let wi = 0; wi < this.activeWorlds.length; wi++) {
      const list = this.byWorld[this.activeWorlds[wi]];
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const g = list[i];
        if (g.hidden) continue;
        const img = g.img;
        let seen = false;
        for (let ci = 0; ci < cams.length; ci++) {
          const c = cams[ci];
          if (!c.visible) continue;
          const v = c.worldView;
          if (img.x > v.x - 60 && img.x < v.right + 60 && img.y > v.y - 60 && img.y < v.bottom + 60) { seen = true; break; }
        }
        if (!seen) continue;
        // rüzgâr: harita boyunca çapraz ilerleyen sağanak + küçük titreşim
        const gust = Math.max(0, Math.sin(t * 0.7 - (g.gx + g.gy) * 0.18));
        const wind = Math.sin(t * 2.2 + g.phase) * 0.05 + gust * gust * 0.12 + Math.sin(t * 5.3 + g.phase * 1.7) * 0.015;
        // yakındaki birimler öbeği iki yana açar
        let push = 0;
        if (hasUnits) {
          for (const u of unitsMap.values()) {
            if (u.off !== g.off) continue;
            const dx = g.gx - u.cx;
            if (dx > 0.6 || dx < -0.6) continue;
            const dy = g.gy - u.cy;
            if (dy > 0.6 || dy < -0.6) continue;
            const d2 = dx * dx + dy * dy;
            if (d2 < 0.36) push += (dx - dy >= 0 ? 1 : -1) * (1 - Math.sqrt(d2) / 0.6) * 0.55;
          }
        }
        g.bend += (push - g.bend) * k;
        img.setRotation(wind + g.bend);
      }
    }
  }
}

// ---------------------------------------------------------------- vuruş hissi
/** Vuran birimin animasyonunu kısa süre dondurur, hedefi beyaz parlatır. Ağır vuruşta küçük kamera sarsıntısı. */
export function hitStop(scene, attacker, victim, heavy = false) {
  const ms = heavy ? 55 : 40;
  const a = attacker.spr;
  if (a.anims.isPlaying) {
    a.anims.pause();
    scene.time.delayedCall(ms, () => a.active && !attacker.dying && a.anims.resume());
  }
  if (victim && victim.spr.active && !victim.dying) {
    const v = victim.spr;
    v.setTintFill(0xfff4e0);
    if (v.anims.isPlaying) v.anims.pause();
    scene.time.delayedCall(ms + 15, () => {
      if (!v.active) return;
      if (!victim.burn) v.clearTint();
      if (!victim.dying) v.anims.resume();
    });
  }
  if (heavy) scene.cameras.main.shake(75, 0.0028);
}
