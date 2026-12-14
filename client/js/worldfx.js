// Dünya efektleri (GPU dostu):
//   • RiverPipeline – nehir dokusunda akan su: suyu renginden tanır (mavi > kırmızı/yeşil), dalga kırılması,
//                     kıyıda köpük, güneş parıltısı. Ek doku/atlas yok, CPU maliyeti yok.
//   • Foliage       – Blender'da render edilmiş çimen öbekleri: rüzgâr dalgası + yanından geçen birimden uzağa eğilme;
//                     ekran dışındakiler hesaplanmaz, üstüne yapı kurulan hücrelerdekiler gizlenir.
//   • hitStop       – vuruş karesinde yalnız vuran ve vurulan birimin animasyonu birkaç ms donar (ağ senkronunu bozmaz).
import { store } from './store.js';

const RIVER_FRAG = `
precision mediump float;
uniform sampler2D uMainSampler;
uniform sampler2D uNormalSampler;
uniform float uTime;
uniform vec2 uTexel;
uniform float uSnow;
uniform float uWetness;
uniform float uWarmth;
uniform float uAutumn;
varying vec2 outTexCoord;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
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
    if (uSnow > 0.015) {
      vec4 nSample = texture2D(uNormalSampler, outTexCoord);
      float nz = (nSample.b / max(nSample.a, 0.004)) * 2.0 - 1.0;
      float upSlope = smoothstep(0.28, 0.74, nz);
      float fn = noise(px * 0.045) * 0.65 + noise(px * 0.13) * 0.35;
      float th = mix(0.86, 0.18, uSnow);
      float structCov = smoothstep(th, th + 0.28, upSlope + (fn - 0.35) * 0.40) * smoothstep(0.0, 0.25, uSnow);
      // Kıyı çimleri kışın zeminle birebir aynı yoğunlukta karla örtülür; köprüler ve kayalar normal eğimiyle kaplanır!
      float grassSnow = grassM * smoothstep(0.04, 0.78, uSnow) * (0.86 + 0.14 * fn);
      float cov = max(structCov * 0.88, grassSnow * 0.94);
      vec3 snowCol = mix(vec3(0.75, 0.84, 0.95), vec3(0.95, 0.98, 1.0), smoothstep(0.35, 0.92, nz));
      rgb = mix(rgb, snowCol, clamp(cov, 0.0, 0.95));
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
  float rainRip = uWetness * smoothstep(0.76, 0.95, noise(px / vec2(7.0, 4.0) + vec2(t * 2.8, -t * 3.4))) * 0.24;
  float iceShore = uSnow * shore * smoothstep(0.28, 0.78, n1 * 0.55 + n2 * 0.45);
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
    this.wetness = 0;
    this.warmth = 0;
    this.autumn = 0;
  }
  setClimate(snow, wetness, warmth, autumn = 0) {
    this.snow = snow;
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

// ---------------------------------------------------------------- çimen öbekleri
const TUFT_PER_WORLD = 260;

export class Foliage {
  constructor(scene, wpt) {
    this.scene = scene;
    this.wpt = wpt;
    this.tufts = [];
    this.sigs = {};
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
        const img = this.scene.add.image(p.x, p.y, name).setOrigin(sp.ax / sp.w, sp.ay / sp.h).setScale((0.8 + rnd() * 0.45) / sp.k).setDepth(x + y - 0.05);
        if (rnd() < 0.5) img.setFlipX(true);
        this.scene.climate?.attachSprite(img, name + '_n', { foliage: true, snowMul: 0.92 });
        this.tufts.push({ img, world, off, gx: x, gy: y, phase: x * 0.9 + y * 0.6, bend: 0, hidden: false });
        made++;
      }
    }
  }

  /** Yapı kurulan hücrelerdeki öbekleri gizler (yalnız o dünyanın yapı imzası değişince). */
  syncBuildings(worlds) {
    for (const [name, w] of Object.entries(worlds)) {
      if (this.sigs[name] === w.sig) continue;
      this.sigs[name] = w.sig;
      const cells = [...(w.cells || new Map()).keys()].map((k) => k.split(',').map(Number));
      for (const t of this.tufts) {
        if (t.world !== name) continue;
        t.hidden = cells.some(([x, y]) => Math.abs(t.gx - x) < 0.75 && Math.abs(t.gy - y) < 0.75);
        t.img.setVisible(!t.hidden);
      }
    }
  }

  update(timeMs, dt, units, cams) {
    const t = timeMs * 0.0016;
    const k = Math.min(1, dt * 10);
    for (const g of this.tufts) {
      if (g.hidden) continue;
      const img = g.img;
      let seen = false;
      for (const c of cams) {
        const v = c.worldView;
        if (c.visible && img.x > v.x - 60 && img.x < v.right + 60 && img.y > v.y - 60 && img.y < v.bottom + 60) { seen = true; break; }
      }
      if (!seen) continue;
      // rüzgâr: harita boyunca çapraz ilerleyen sağanak + küçük titreşim
      const gust = Math.max(0, Math.sin(t * 0.7 - (g.gx + g.gy) * 0.18));
      const wind = Math.sin(t * 2.2 + g.phase) * 0.05 + gust * gust * 0.12 + Math.sin(t * 5.3 + g.phase * 1.7) * 0.015;
      // yakındaki birimler öbeği iki yana açar
      let push = 0;
      for (const u of units) {
        if (u.off !== g.off) continue;
        const dx = g.gx - u.cx;
        const dy = g.gy - u.cy;
        const d2 = dx * dx + dy * dy;
        if (d2 < 0.36) push += (dx - dy >= 0 ? 1 : -1) * (1 - Math.sqrt(d2) / 0.6) * 0.55;
      }
      g.bend += (push - g.bend) * k;
      img.setRotation(wind + g.bend);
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
