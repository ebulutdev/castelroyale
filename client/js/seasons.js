// Kule İttifakı — 4 Mevsim Dinamik Zemin, Gerçek Zamanlı Kar Birikimi & Dinamik Meşale Işıklandırması (WebGL)
//   • SeasonGroundPipeline – 4 PBR mevsim dokusunu yükseklik maskesiyle 5 sn'de pürüzsüz harmanlar,
//                            çukurlardan başlayarak kar doldurur, yağmurda ıslak parlama ve meşale çevresinde kar erimesi yapar.
//   • SnowAccPipeline      – Kule, sur, kamp, ağaç ve ASKERLERİN Normal haritasını (dot(N, UP)) okuyarak
//                            çatılara, dallara, miğferlere ve omuz zırhlarına gerçek 3B kar biriktirir;
//                            meşale yakınında karı eritir ve normal tabanlı sıcak turuncu meşale ışığı vurur.
//   • ClimateController    – Sunucu iklim paketini pürüzsüzleştirir, canlı 20 kare Cycles meşale alevlerini yönetir.
import { store } from './store.js';

const SEASON_KEYS = {
  spring: 'ground_spring',
  summer: 'ground_summer',
  autumn: 'ground_autumn',
  winter: 'ground_winter',
};

const MAX_GROUND_TORCHES = 12;
const MAX_SPRITE_TORCHES = 8;

// ---------------------------------------------------------------- Zemin Mevsim + Kar + Islaklık + Meşale Shader'ı
const GROUND_FRAG = `
precision mediump float;
uniform sampler2D uMainSampler;
uniform sampler2D uNextSampler;
uniform sampler2D uMaskSampler;
uniform float uBlend;
uniform float uSnow;
uniform float uWetness;
uniform float uTime;
uniform vec4 uGroundRect;
uniform vec4 uTorches[${MAX_GROUND_TORCHES}];
uniform int uTorchCount;
varying vec2 outTexCoord;
varying vec4 outTint;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  vec4 colA = texture2D(uMainSampler, outTexCoord);
  vec4 colB = texture2D(uNextSampler, outTexCoord);
  vec3 mask = texture2D(uMaskSampler, outTexCoord).rgb; // R=yükseklik/çukur, G=patika, B=çayır
  vec2 wp = uGroundRect.xy + outTexCoord * uGroundRect.zw;

  // 1) Yükseklik maskesi + organik gürültü tabanlı 4-6 sn pürüzsüz mevsim geçişi
  float n1 = vnoise(wp * 0.011);
  float n2 = vnoise(wp * 0.036 + 7.3);
  float hSig = clamp(mask.r * 0.72 + n1 * 0.20 + n2 * 0.08, 0.0, 1.0);
  float blendMask = smoothstep(clamp(1.0 - uBlend * 1.48, 0.0, 1.0), clamp(1.36 - uBlend * 1.36, 0.01, 1.0), (1.0 - hSig) + 0.14);
  blendMask = mix(blendMask, uBlend, 0.25) * step(0.001, uBlend);
  vec3 rgb = mix(colA.rgb, colB.rgb, clamp(blendMask, 0.0, 1.0));

  // 2) Dinamik meşale sıcaklığı (hem ışık hem de meşale etrafındaki karı eriten ısı haritası!)
  vec3 torchLight = vec3(0.0);
  float torchHeat = 0.0;
  for (int i = 0; i < ${MAX_GROUND_TORCHES}; i++) {
    if (i >= uTorchCount) break;
    vec4 t = uTorches[i];
    vec2 dv = wp - t.xy;
    dv.y *= 1.55; // 45° izometrik eliptik ışık havuzu
    float d = length(dv) / max(1.0, t.z);
    if (d < 1.35) {
      float att = pow(clamp(1.0 - d, 0.0, 1.0), 2.15) * t.w;
      torchLight += vec3(1.0, 0.48, 0.14) * att;
      torchHeat += clamp(1.0 - d * 1.18, 0.0, 1.0) * t.w;
    }
  }
  torchHeat = clamp(torchHeat, 0.0, 1.0);

  // 3) Çukur-öncelikli dinamik kar örtüsü (kar yağdıkça önce taş araları ve çukurlar dolar, baharda erir)
  float snowEff = clamp(uSnow - torchHeat * 0.78, 0.0, 1.0);
  if (snowEff > 0.01) {
    float hollowFirst = 1.0 - hSig;
    float fill = smoothstep(1.05 - snowEff * 1.35, 1.28 - snowEff * 1.12, hollowFirst + n2 * 0.22);
    float sparkle = smoothstep(0.84, 0.98, vnoise(wp * 0.19 + vec2(uTime * 0.25, -uTime * 0.18))) * 0.12;
    vec3 snowCol = mix(vec3(0.75, 0.84, 0.95), vec3(0.95, 0.98, 1.0), clamp(0.35 + hSig * 0.65, 0.0, 1.0)) + sparkle;
    // Zemin dokusu zaten kış ise aşırı beyazlamayı önle (mevsim dokusunun derin gölgelerini koru)
    float luma = dot(rgb, vec3(0.299, 0.587, 0.114));
    float needSnow = smoothstep(0.78, 0.42, luma) * 0.75 + 0.25;
    rgb = mix(rgb, snowCol, clamp(fill * snowEff * needSnow * 0.78, 0.0, 0.85));
  }

  // 4) Yağmur ıslaklığı: koyulaşan çamurlu toprak patika + mikro su parıltısı
  if (uWetness > 0.01) {
    float wet = uWetness * (0.42 + 0.58 * mask.g);
    rgb *= (1.0 - wet * 0.22);
    float rip = vnoise(wp * 0.085 + vec2(-uTime * 0.9, uTime * 1.2));
    float spec = smoothstep(0.72, 0.94, rip * 0.65 + n2 * 0.35) * wet * (0.20 + 0.18 * mask.g);
    rgb += vec3(0.62, 0.74, 0.88) * spec;
  }

  // 5) Meşale sıcak ışık havuzunu zemine ekle (Reinhard yumuşak sıkıştırma: gündüz patlamaz, kış/yağmurda parlar!)
  vec3 tSafe = torchLight / (vec3(1.0) + torchLight * 0.65);
  float contrastBoost = 0.36 + 0.58 * uSnow + 0.38 * uWetness;
  rgb += tSafe * contrastBoost * (0.42 + 0.58 * rgb);

  // Mevsimsel genel atmosfer tonu (hafif, renkleri boğmadan)
  rgb *= outTint.rgb;
  gl_FragColor = vec4(rgb * colA.a, colA.a);
}
`;

export class SeasonGroundPipeline extends Phaser.Renderer.WebGL.Pipelines.SinglePipeline {
  constructor(game) {
    super({ game, fragShader: GROUND_FRAG });
    this.climate = null;
    this.nextGlTex = null;
    this.maskGlTex = null;
    this.torchesFlat = new Float32Array(MAX_GROUND_TORCHES * 4);
    this.torchCount = 0;
  }

  onBind(gameObject) {
    if (this.vertexCount > 0) this.flush();
    const gl = this.gl;
    const c = this.climate;
    if (!c) return;

    this.set1i('uNextSampler', 1);
    this.set1i('uMaskSampler', 2);

    const nextTex = this.nextGlTex || gameObject?.texture?.source?.[0]?.glTexture?.webGLTexture;
    const maskTex = this.maskGlTex || nextTex;
    if (nextTex) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, nextTex);
    }
    if (maskTex) {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, maskTex);
    }
    gl.activeTexture(gl.TEXTURE0);

    const gx = gameObject ? gameObject.x : 0;
    const gy = gameObject ? gameObject.y : 0;
    const gw = gameObject ? gameObject.displayWidth : 2300;
    const gh = gameObject ? gameObject.displayHeight : 2160;
    this.set4f('uGroundRect', gx, gy, gw, gh);
    this.set1f('uBlend', c.blend);
    this.set1f('uSnow', c.snow);
    this.set1f('uWetness', c.wetness);
    this.set1f('uTime', this.game.loop.time * 0.001);

    const n = c.fillTorchesForRect(gx, gy, gw, gh, this.torchesFlat, MAX_GROUND_TORCHES);
    this.set1i('uTorchCount', n);
    if (n > 0) this.set4fv('uTorches', this.torchesFlat);
  }
}

// ---------------------------------------------------------------- Sprite Gerçek Zamanlı Kar Birikimi + Meşale Normal Shader'ı
// Kule çatıları, taş çıkıntılar, ağaç dalları, duvarlar, kamplar VE sahada yürüyen/savaşan askerlerin
// miğferleri, omuz zırhları ve kalkan üst kenarlarına Dünya Normali (N.z) ile gerçekçi kar biriktirir!
const SNOW_SPRITE_FRAG = `
precision mediump float;
uniform sampler2D uMainSampler;
uniform sampler2D uNormalSampler;
uniform float uSnow;
uniform float uWetness;
uniform float uAutumn;
uniform float uTime;
uniform vec4 uObjPos;   // x, y, dispW, dispH
uniform vec4 uObjUV;    // u0, v0, du, dv
uniform vec4 uObjFlags; // flipSign (-1/1), isFoliage, isUnit, snowMul
uniform vec4 uTorches[${MAX_SPRITE_TORCHES}];
uniform int uTorchCount;
varying vec2 outTexCoord;
varying float outTintEffect;
varying vec4 outTint;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  vec4 tex = texture2D(uMainSampler, outTexCoord);
  if (tex.a < 0.004) { gl_FragColor = vec4(0.0); return; }

  // Phaser 3 standart tint / tintFill desteği (vuruş beyaz parlaması, yanma, hasar kırmızı parlaması bozulmaz!)
  vec4 tint = vec4(outTint.bgr * outTint.a, outTint.a);
  vec4 color;
  if (outTintEffect == 0.0) {
    color = tex * tint;
  } else if (outTintEffect == 1.0) {
    color = vec4(tint.rgb * tex.a, tex.a * tint.a);
  } else {
    color = vec4(mix(tex.rgb, tint.rgb, tint.a) * tex.a, tex.a);
  }
  if (outTintEffect == 1.0) {
    gl_FragColor = color;
    return;
  }

  // Önçarpımsız saf renk
  float alpha = color.a;
  vec3 rgb = alpha > 0.004 ? (color.rgb / alpha) : vec3(0.0);

  vec4 nSample = texture2D(uNormalSampler, outTexCoord);
  float objMask = nSample.a; // Gölge piksellerinde 0.0 → gölgeye ASLA kar düşmez!

  if (objMask > 0.06) {
    // WebGL UNPACK_PREMULTIPLY_ALPHA_WEBGL=true olduğundan normal kanalını un-premultiply et!
    vec3 nRaw = clamp(nSample.rgb / max(objMask, 0.004), 0.0, 1.0);
    vec3 N = normalize(vec3(
      (nRaw.r * 2.0 - 1.0) * uObjFlags.x,
      nRaw.g * 2.0 - 1.0,
      nRaw.b * 2.0 - 1.0
    ));
    // Yerel sprite UV → yaklaşık dünya koordinatı
    vec2 localUV = (outTexCoord - uObjUV.xy) / max(vec2(0.0001), uObjUV.zw);
    vec2 wp = uObjPos.xy + (localUV - vec2(0.5, 0.78)) * uObjPos.zw;

    // 1) Sonbaharda yeşil yapraklı ağaç/çimen tonlarını sıcak kehribar-kızıla kaydır
    if (uAutumn > 0.02 && uObjFlags.y > 0.5) {
      float greenness = clamp((rgb.g - max(rgb.r, rgb.b) * 0.88) * 3.8, 0.0, 1.0);
      vec3 autCol = vec3(rgb.g * 1.25 + 0.08, rgb.g * 0.62 + 0.02, rgb.b * 0.35);
      rgb = mix(rgb, autCol, greenness * uAutumn * 0.72);
    }

    // 2) Yakın meşale ışığı (normal tabanlı!) + ısı erimesi
    vec3 tLight = vec3(0.0);
    float tHeat = 0.0;
    for (int i = 0; i < ${MAX_SPRITE_TORCHES}; i++) {
      if (i >= uTorchCount) break;
      vec4 t = uTorches[i];
      vec2 dv = wp - t.xy;
      dv.y *= 1.4;
      float d = length(dv) / max(1.0, t.z);
      if (d < 1.3) {
        float att = pow(clamp(1.0 - d, 0.0, 1.0), 1.85) * t.w;
        vec3 L = normalize(vec3(-dv.x, -dv.y, 65.0));
        float ndl = 0.42 + 0.58 * max(0.0, dot(N, L));
        tLight += vec3(1.0, 0.50, 0.16) * att * ndl;
        tHeat += clamp(1.0 - d * 1.15, 0.0, 1.0) * t.w;
      }
    }
    tHeat = clamp(tHeat, 0.0, 1.0);

    // 3) Gerçek Zamanlı Yukarı-Bakan Yüzey Kar Birikimi (çatı, taş çıkıntı, dal, miğfer, omuz, kalkan üstü!)
    float snowAmt = clamp(uSnow * uObjFlags.w - tHeat * 0.72, 0.0, 1.0);
    float snowCov = 0.0;
    if (snowAmt > 0.015) {
      float upSlope = smoothstep(0.26, 0.72, N.z);
      // Askerlerde (isUnit > 0.5) üst yarıya (miğfer, omuz, kalkan üstü) biraz daha net tutunsun
      float heightBias = uObjFlags.z > 0.5 ? smoothstep(0.78, 0.18, localUV.y) * 0.28 + 0.72 : 1.0;
      float fn = vnoise(wp * 0.14 + vec2(3.1, 7.4)) * 0.65 + vnoise(wp * 0.36) * 0.35;
      float thresh = mix(0.84, 0.16, snowAmt);
      snowCov = smoothstep(thresh, thresh + 0.30, upSlope * heightBias + (fn - 0.35) * 0.42) * smoothstep(0.0, 0.25, snowAmt);
      snowCov *= objMask;
      // Buz mavisi gölge → bembeyaz tepe kar rengi + çok ince kar kıvılcımı
      float glint = smoothstep(0.86, 0.98, vnoise(wp * 0.32 + uTime * 0.15)) * 0.12;
      vec3 snowCol = mix(vec3(0.76, 0.86, 0.97), vec3(0.97, 0.99, 1.0), smoothstep(0.35, 0.92, N.z)) + glint;
      rgb = mix(rgb, snowCol, clamp(snowCov * 0.92, 0.0, 0.94));
    }

    // 4) Yağmur ıslaklığı parlaması (kar olmayan taş, çatı ve çelik zırhlarda)
    if (uWetness > 0.02) {
      float wetSpec = smoothstep(0.38, 0.88, N.z) * (1.0 - snowCov) * uWetness;
      rgb = rgb * (1.0 - uWetness * 0.08) + vec3(0.55, 0.68, 0.84) * wetSpec * 0.16;
    }

    // 5) Dinamik meşale sıcak ışıklandırması (Reinhard yumuşatma: gündüz taş duvar patlamaz, kış ve yağmurda parlar!)
    vec3 tSafe = tLight / (vec3(1.0) + tLight * 0.85);
    float tBoost = 0.32 + 0.58 * uSnow + 0.38 * uWetness;
    rgb += tSafe * tBoost * (0.35 + 0.65 * rgb);
  }

  gl_FragColor = vec4(clamp(rgb, 0.0, 1.0) * alpha, alpha);
}
`;

export class SnowAccPipeline extends Phaser.Renderer.WebGL.Pipelines.SinglePipeline {
  constructor(game) {
    super({ game, fragShader: SNOW_SPRITE_FRAG });
    this.climate = null;
    this.fallbackNormalTex = null;
    this.torchesFlat = new Float32Array(MAX_SPRITE_TORCHES * 4);
  }

  ensureFallbackNormal() {
    if (this.fallbackNormalTex) return this.fallbackNormalTex;
    const gl = this.gl;
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, t);
    // Varsayılan normal: düz yukarı (0.5, 0.5, 0.92, 1.0)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 232, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.activeTexture(gl.TEXTURE0);
    this.fallbackNormalTex = t;
    return t;
  }

  onBind(gameObject) {
    if (this.vertexCount > 0) this.flush();
    const gl = this.gl;
    const c = this.climate;
    if (!c) return;

    this.set1i('uNormalSampler', 1);
    let nGl = null;
    if (gameObject && gameObject._normalKey && c.scene.textures.exists(gameObject._normalKey)) {
      nGl = c.scene.textures.get(gameObject._normalKey)?.source?.[0]?.glTexture?.webGLTexture || null;
    }
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, nGl || this.ensureFallbackNormal());
    gl.activeTexture(gl.TEXTURE0);

    // Dünya koordinatı (Container içindeki birimler dahil!)
    let wx = gameObject ? gameObject.x : 0;
    let wy = gameObject ? gameObject.y : 0;
    if (gameObject && gameObject.parentContainer) {
      wx += gameObject.parentContainer.x;
      wy += gameObject.parentContainer.y;
    }
    const dw = gameObject ? gameObject.displayWidth : 100;
    const dh = gameObject ? gameObject.displayHeight : 100;
    const fr = gameObject?.frame;
    const u0 = fr ? fr.u0 : 0;
    const v0 = fr ? fr.v0 : 0;
    const du = fr ? Math.max(0.0001, fr.u1 - fr.u0) : 1;
    const dv = fr ? Math.max(0.0001, fr.v1 - fr.v0) : 1;
    const flipSign = gameObject?.flipX ? -1.0 : 1.0;
    const flags = gameObject?._snowMeta || { foliage: 0, unit: 0, mul: 1.0 };

    this.set1f('uSnow', c.snow);
    this.set1f('uWetness', c.wetness);
    this.set1f('uAutumn', c.autumn);
    this.set1f('uTime', this.game.loop.time * 0.001);
    this.set4f('uObjPos', wx, wy, dw, dh);
    this.set4f('uObjUV', u0, v0, du, dv);
    this.set4f('uObjFlags', flipSign, flags.foliage, flags.unit, flags.mul);

    const n = c.fillTorchesNear(wx, wy, this.torchesFlat, MAX_SPRITE_TORCHES);
    this.set1i('uTorchCount', n);
    if (n > 0) this.set4fv('uTorches', this.torchesFlat);
  }
}

// ---------------------------------------------------------------- ClimateController: 4 Mevsim + Meşaleler + Shader Bağlantıları
export class ClimateController {
  static preload(scene, M) {
    const g = M.ground || {};
    if (g.seasons) {
      for (const [s, path] of Object.entries(g.seasons)) {
        if (SEASON_KEYS[s]) scene.load.image(SEASON_KEYS[s], path);
      }
    }
    if (g.mask) scene.load.image('ground_mask', g.mask);
    if (M.river?.normal) scene.load.image('river_n', M.river.normal);

    // Tüm sprite ve birlik normal haritaları (gerçek 3B kar birikimi + meşale aydınlatması)
    for (const [key, s] of Object.entries(M.sprites || {})) {
      if (s.normal) scene.load.image(key + '_n', s.normal);
    }
    for (const [key, u] of Object.entries(M.units || {})) {
      if (u.normal) scene.load.image('u_' + key + '_n', u.normal);
    }

    // Prosedürel Cycles 20 kare meşale alevi + Additive ışık halesi
    const tf = M.fx?.torch_flame;
    if (tf?.atlas && tf?.json) scene.load.atlas('torch_flame', tf.atlas, tf.json);
    if (M.fx?.torch_glow?.file) scene.load.image('torch_glow', M.fx.torch_glow.file);
  }

  constructor(scene) {
    this.scene = scene;
    this.season = 'spring';
    this.nextSeason = 'summer';
    this.blend = 0;
    this.snow = 0;
    this.wetness = 0;
    this.summer = 0;
    this.autumn = 0;
    this.weather = 'clear';
    this.windX = -0.22;
    this.windY = 1.0;
    this.year = 800;
    this.prog = 0;
    this.timeLeft = 60;

    this.grounds = [];
    this.torches = []; // { id, x, y, radius, baseInt, phase, curInt, objs: [] }
    this.torchGroups = new Map(); // groupKey -> array of torch records
    this.isWebGL = !!(scene.renderer && scene.renderer.pipelines);

    // 20 kare Cycles meşale alevi animasyonu
    const tf = store.manifest.fx?.torch_flame;
    if (tf && scene.textures.exists('torch_flame') && !scene.anims.exists('torch_flame_loop')) {
      const frames = [];
      for (let i = 0; i < (tf.frames || 20); i++) frames.push({ key: 'torch_flame', frame: `f_${i}` });
      scene.anims.create({ key: 'torch_flame_loop', frames, frameRate: tf.fps || 22, repeat: -1 });
    }

    if (this.isWebGL) {
      const pipes = scene.renderer.pipelines;
      if (!pipes.has('SeasonGround')) pipes.add('SeasonGround', new SeasonGroundPipeline(scene.game));
      if (!pipes.has('SnowAcc')) pipes.add('SnowAcc', new SnowAccPipeline(scene.game));
      this.groundPipe = pipes.get('SeasonGround');
      this.snowPipe = pipes.get('SnowAcc');
      this.groundPipe.climate = this;
      this.snowPipe.climate = this;
      if (scene.textures.exists('ground_mask')) {
        this.groundPipe.maskGlTex = scene.textures.get('ground_mask')?.source?.[0]?.glTexture?.webGLTexture || null;
      }
    }
  }

  /** Zemin görselini 4 mevsim WebGL boru hattına bağlar. */
  attachGround(img) {
    if (!img) return img;
    this.grounds.push(img);
    if (this.isWebGL && this.groundPipe && this.scene.textures.exists('ground_spring')) {
      img.setTexture('ground_spring');
      img.setPipeline('SeasonGround');
      this.syncGroundTextures();
    }
    return img;
  }

  /** Herhangi bir bina, ağaç, duvar, kamp veya birlik sprite'ına gerçek zamanlı kar + meşale shader'ı takar. */
  attachSprite(spr, normalKey, opts = {}) {
    if (!spr || !this.isWebGL || !this.snowPipe) return spr;
    spr._normalKey = normalKey;
    spr._snowMeta = {
      foliage: opts.foliage ? 1.0 : 0.0,
      unit: opts.unit ? 1.0 : 0.0,
      mul: opts.snowMul ?? 1.0,
    };
    spr.setPipeline('SnowAcc');
    return spr;
  }

  /** Sprite texture değiştiğinde (ör. kule hasar durumu) normal anahtarını günceller. */
  setSpriteNormal(spr, normalKey) {
    if (spr) spr._normalKey = normalKey;
  }

  /** Canlı 20 kare Cycles meşale alevi + titreşen sıcak ışık halesi + ısı kaynağı ekler. */
  addTorch(groupKey, x, y, depth, opts = {}) {
    const scale = opts.scale ?? 0.34;
    const radius = opts.radius ?? 195;
    const baseInt = opts.intensity ?? 1.0;
    const objs = [];
    const glowKey = this.scene.textures.exists('torch_glow') ? 'torch_glow' : 'glow';
    const gl = this.scene.add.image(x, y - 6 * scale, glowKey)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(depth + 0.25)
      .setScale(scale * (glowKey === 'torch_glow' ? 1.35 : 2.2))
      .setAlpha(0.68);
    objs.push(gl);

    let flame = null;
    if (this.scene.anims.exists('torch_flame_loop')) {
      flame = this.scene.add.sprite(x, y + 2, 'torch_flame', 'f_0')
        .setOrigin(0.5, 0.84)
        .setScale(scale)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(depth + 0.35);
      flame.play({ key: 'torch_flame_loop', startFrame: Math.floor(Math.random() * 20) });
      objs.push(flame);
    }

    const rec = {
      x, y, radius, baseInt,
      phase: Math.random() * 62.8,
      curInt: baseInt,
      gl, flame,
      baseGlowScale: gl.scaleX,
      objs,
    };
    this.torches.push(rec);
    if (groupKey) {
      if (!this.torchGroups.has(groupKey)) this.torchGroups.set(groupKey, []);
      this.torchGroups.get(groupKey).push(rec);
    }
    return rec;
  }

  /** Belirli bir gruba (ör. 'own_barriers' veya 'tower_own') ait tüm meşaleleri temizler. */
  clearTorchGroup(groupKey) {
    const list = this.torchGroups.get(groupKey);
    if (!list) return;
    const rm = new Set(list);
    for (const t of list) {
      for (const o of t.objs) if (o && o.scene) o.destroy();
    }
    this.torches = this.torches.filter((t) => !rm.has(t));
    this.torchGroups.delete(groupKey);
  }

  syncGroundTextures() {
    const curK = SEASON_KEYS[this.season] || 'ground_spring';
    const nxtK = SEASON_KEYS[this.nextSeason] || curK;
    if (this.scene.textures.exists(curK)) {
      for (const img of this.grounds) {
        if (img.active && img.texture.key !== curK) img.setTexture(curK);
      }
    }
    if (this.groundPipe && this.scene.textures.exists(nxtK)) {
      this.groundPipe.nextGlTex = this.scene.textures.get(nxtK)?.source?.[0]?.glTexture?.webGLTexture || null;
    }
  }

  /** Sunucudan gelen climate nesnesini alır ve hedefleri günceller. */
  syncFromServer(cl) {
    if (!cl) return;
    const seasonChanged = cl.season !== this.season || cl.nextSeason !== this.nextSeason;
    this.season = cl.season || 'spring';
    this.nextSeason = cl.nextSeason || 'summer';
    this.year = cl.year ?? 800;
    this.prog = cl.prog ?? 0;
    this.timeLeft = cl.timeLeft ?? 60;
    this.weather = cl.weather || 'clear';
    this.windX = cl.windX ?? -0.22;
    this.windY = cl.windY ?? 1.0;
    this._tBlend = cl.blend ?? 0;
    this._tSnow = cl.snow ?? 0;
    this._tWet = cl.wetness ?? 0;
    const b = cl.blend || 0;
    // Yaz & Sonbahar pürüzsüz mevsim katsayıları (nehir kıyısı ve ağaçlar zeminle birebir uyumlu geçiş yapar!)
    this._tSummer = this.season === 'summer' ? (1.0 - b) : (this.nextSeason === 'summer' ? b : 0.0);
    this._tAutumn = this.season === 'autumn' ? (1.0 - b) : (this.nextSeason === 'autumn' ? b : 0.0);
    if (seasonChanged) this.syncGroundTextures();
  }

  /** 60 FPS güncelleme: iklim değerlerini pürüzsüzleştirir, meşale titreşimini hesaplar. */
  update(timeMs, dt) {
    const k = Math.min(1, dt * 4.5);
    if (this._tBlend !== undefined) {
      // Mevsim devrinde blend 1→0 sıçramasını anında kabul et (tersine geri sarmasın)
      if (this._tBlend < this.blend - 0.5) this.blend = this._tBlend;
      else this.blend += (this._tBlend - this.blend) * Math.min(1, dt * 8);
    }
    if (this._tSnow !== undefined) this.snow += (this._tSnow - this.snow) * k;
    if (this._tWet !== undefined) this.wetness += (this._tWet - this.wetness) * k;
    if (this._tSummer !== undefined) this.summer += (this._tSummer - this.summer) * k;
    if (this._tAutumn !== undefined) this.autumn += (this._tAutumn - this.autumn) * k;

    // Meşale titreşimi: doğal sıcak kor darbesi (kış ve yağmurda daha sıcak parlar!)
    const t = timeMs * 0.001;
    const coldBoost = 0.85 + this.snow * 0.45 + this.wetness * 0.28;
    for (let i = 0; i < this.torches.length; i++) {
      const tr = this.torches[i];
      const f = 0.86
        + 0.11 * Math.sin(t * 9.4 + tr.phase)
        + 0.07 * Math.sin(t * 17.3 + tr.phase * 1.7)
        + 0.04 * Math.cos(t * 27.1 + tr.phase * 0.6);
      tr.curInt = tr.baseInt * f * coldBoost;
      if (tr.gl && tr.gl.active) {
        tr.gl.setAlpha(Math.min(0.88, 0.42 * f * coldBoost));
        tr.gl.setScale(tr.baseGlowScale * (0.92 + 0.12 * f));
      }
    }

    // Nehir shader'ına 4 mevsim + kar/ıslaklık bilgisini pürüzsüz aktar (kıyı şeridi zeminle %100 kaynaşır!)
    const rPipe = this.scene.renderer?.pipelines?.get?.('River');
    if (rPipe && rPipe.setClimate) {
      rPipe.setClimate(this.snow, this.wetness, this.summer, this.autumn);
    }
  }

  fillTorchesForRect(gx, gy, gw, gh, outArr, maxN) {
    const pad = 280;
    const x0 = gx - pad;
    const y0 = gy - pad;
    const x1 = gx + gw + pad;
    const y1 = gy + gh + pad;
    let n = 0;
    for (let i = 0; i < this.torches.length && n < maxN; i++) {
      const tr = this.torches[i];
      if (tr.x < x0 || tr.x > x1 || tr.y < y0 || tr.y > y1) continue;
      const o = n * 4;
      outArr[o] = tr.x;
      outArr[o + 1] = tr.y;
      outArr[o + 2] = tr.radius;
      outArr[o + 3] = tr.curInt;
      n++;
    }
    return n;
  }

  fillTorchesNear(wx, wy, outArr, maxN) {
    let n = 0;
    for (let i = 0; i < this.torches.length && n < maxN; i++) {
      const tr = this.torches[i];
      const dx = tr.x - wx;
      const dy = tr.y - wy;
      const r = tr.radius * 1.35;
      if (dx * dx + dy * dy > r * r) continue;
      const o = n * 4;
      outArr[o] = tr.x;
      outArr[o + 1] = tr.y;
      outArr[o + 2] = tr.radius;
      outArr[o + 3] = tr.curInt;
      n++;
    }
    return n;
  }
}
