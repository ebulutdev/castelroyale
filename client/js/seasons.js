// Kule İttifakı — 4 Mevsim Dinamik Zemin, Fiziksel AO-Korumalı Kar/Erime & Dinamik Meşale Işıklandırması (WebGL)
//   • SeasonGroundPipeline – 4 PBR mevsim dokusunu 4 aşamalı kırağı/kar/erime (uFrost/uSnow/uThaw) ile harmanlar,
//                            çukurlardan başlayarak kar doldurur, baharda güneşli yüzeylerden ıslak erime yapar,
//                            meşale çevresinde gürültülü organik erime halesi ve soft-knee sıcak ışık üretir.
//   • SnowAccPipeline      – Kayıpsız doğrusal rg_snow_v2 (RG=normal, B=Cycles Height×AO×UpGate, A=objMask) ve
//                            eski v1 normal haritalarını destekler; Cycles AO ve ahşap/taş dokusunu korur,
//                            yarı saydam kenarlarda beyaz hale (alpha fringing) bırakmaz, karda meşale patlatmaz.
//   • ClimateController    – Sunucu iklim paketini pürüzsüzleştirir, Schmitt-trigger histerezis ile açık havada
//                            SnowAcc ↔ MultiPipeline geçişi yaparak draw-call sayısını %60+ azaltır.
import { store, IS_MOBILE } from './store.js';

const SEASON_KEYS = {
  spring: 'ground_spring',
  summer: 'ground_summer',
  autumn: 'ground_autumn',
  winter: 'ground_winter',
};

const MAX_GROUND_TORCHES = IS_MOBILE ? 6 : 12;
const MAX_SPRITE_TORCHES = 4;
const DEFAULT_SNOW_META = { foliage: 0, unit: 0, mul: 1.0, nfmt: 1 };

// Histerezis (Schmitt trigger) eşikleri: float salınımında kare başı pipeline thrashing'i sıfırlar
const SHADER_ON_THRESH = 0.018;
const SHADER_OFF_THRESH = 0.006;

// ---------------------------------------------------------------- Zemin Mevsim + Kırağı/Kar/Erime + Meşale Shader'ı
const GROUND_FRAG = `
precision mediump float;
uniform sampler2D uMainSampler;
uniform sampler2D uNextSampler;
uniform sampler2D uMaskSampler;
uniform float uBlend;
uniform float uSnow;
uniform float uThaw;
uniform float uFrost;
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
  vec3 rgb = colA.rgb;
  vec2 wp = uGroundRect.xy + outTexCoord * uGroundRect.zw;

  vec3 mask = vec3(0.5, 0.0, 0.5);
  float n1 = 0.5;
  float n2 = 0.5;
  float hSig = 0.5;
  bool needClimate = (uBlend > 0.002 || uSnow > 0.008 || uFrost > 0.01 || uWetness > 0.01);
  if (needClimate) {
    mask = texture2D(uMaskSampler, outTexCoord).rgb; // R=yükseklik/çukur, G=patika, B=çayır
    n2 = vnoise(wp * 0.034 + 7.3);
    if (uBlend > 0.002 || uSnow > 0.008 || uFrost > 0.01) {
      n1 = vnoise(wp * 0.010);
      hSig = clamp(mask.r * 0.70 + n1 * 0.21 + n2 * 0.09, 0.0, 1.0);
    }
  }

  // 1) Yükseklik maskesi + organik gürültü tabanlı yumuşak mevsim geçişi (yalnız geçişte ikinci dokuyu oku!)
  if (uBlend > 0.002) {
    vec4 colB = texture2D(uNextSampler, outTexCoord);
    float blendMask = smoothstep(clamp(1.0 - uBlend * 1.48, 0.0, 1.0), clamp(1.38 - uBlend * 1.38, 0.01, 1.0), (1.0 - hSig) + 0.14);
    blendMask = mix(blendMask, uBlend, 0.28);
    rgb = mix(rgb, colB.rgb, clamp(blendMask, 0.0, 1.0));
  }

  // 2) Dinamik meşale sıcaklığı (kare mesafe erken çıkış + hızlı karesel sönüm)
  vec3 torchLight = vec3(0.0);
  float torchHeat = 0.0;
  if (uTorchCount > 0) {
    for (int i = 0; i < ${MAX_GROUND_TORCHES}; i++) {
      if (i >= uTorchCount) break;
      vec4 t = uTorches[i];
      vec2 dv = wp - t.xy;
      dv.y *= 1.52; // 45° izometrik eliptik ışık havuzu
      float r = max(1.0, t.z);
      float rCut = r * 1.35;
      float d2 = dot(dv, dv);
      if (d2 < rCut * rCut) {
        float d = sqrt(d2) / r;
        float k = clamp(1.0 - d, 0.0, 1.0);
        float att = k * k * t.w;
        torchLight += vec3(1.0, 0.50, 0.15) * att;
        torchHeat += clamp(1.0 - d * 1.12, 0.0, 1.0) * t.w;
      }
    }
    torchHeat = clamp(torchHeat, 0.0, 1.0);
  }

  // 3) Faz 1: Erken kırağı (sonbahar sonu & kış girişinde ani beyaz sıçrama yerine serin kırağı örtüsü)
  float frostAmt = clamp(uFrost * (1.0 - uSnow * 0.72) * (1.0 - torchHeat * 0.8), 0.0, 1.0);
  if (frostAmt > 0.015) {
    float lumaF = dot(rgb, vec3(0.299, 0.587, 0.114));
    float hollowFrost = smoothstep(0.20, 0.85, (1.0 - hSig) * 0.75 + n2 * 0.35);
    vec3 coolFrost = mix(vec3(lumaF * 0.82, lumaF * 0.90, lumaF * 1.02), vec3(0.72, 0.80, 0.90), hollowFrost * 0.45);
    rgb = mix(rgb, coolFrost, frostAmt * (0.20 + 0.24 * hollowFrost));
  }

  // 4) Faz 2-4: Organik karlanma & ıslak bahar erimesi + gürültülü yumuşak meşale erime halesi
  // Gürültüyle kırılan meşale ısısı → cetvelle çizilmiş yuvarlak yeşil delik oluşmaz!
  float organicHeat = clamp(torchHeat * (0.74 + 0.52 * n2) - 0.05, 0.0, 1.0);
  float snowEff = clamp(uSnow - organicHeat * 0.72, 0.0, 1.0);
  float thawWet = 0.0;

  if (uSnow > 0.015 && organicHeat > 0.05) {
    // Eriyen meşale çevresinde doğal nemli toprak sınır halkası
    float meltRim = smoothstep(0.05, 0.34, organicHeat) * smoothstep(0.82, 0.24, organicHeat) * smoothstep(0.05, 0.45, uSnow);
    rgb *= (1.0 - meltRim * 0.15);
    thawWet += meltRim * 0.35;
  }

  if (snowEff > 0.008) {
    float hollowFirst = 1.0 - hSig;
    // Bahar erimesinde güneşli tepe/düzlükler önce erir, gölgeli çukurlar son yamaları tutar
    float thawShift = uThaw * 0.22;
    float fill = smoothstep(1.04 - snowEff * 1.32 + thawShift, 1.30 - snowEff * 1.08 + thawShift * 0.6, hollowFirst + n2 * 0.24);
    ${IS_MOBILE ? 'float sparkle = 0.0;' : 'float sparkle = smoothstep(0.85, 0.98, vnoise(wp * 0.19 + vec2(uTime * 0.22, -uTime * 0.16))) * 0.08;'}
    // ground_winter.webp (AgX) ile birebir kalibre edilmiş yumuşak fiyort kar paleti (asla 1.0 patlamaz)
    vec3 snowCol = mix(vec3(0.66, 0.76, 0.87), vec3(0.89, 0.93, 0.98), clamp(0.32 + hSig * 0.68, 0.0, 1.0)) + sparkle;
    float luma = dot(rgb, vec3(0.299, 0.587, 0.114));
    float needSnow = smoothstep(0.76, 0.40, luma) * 0.72 + 0.28;
    float cov = clamp(fill * snowEff * needSnow * 0.76, 0.0, 0.82);
    // Bahar erimesi kenarında ıslak parlama
    thawWet += uThaw * smoothstep(0.02, 0.45, snowEff) * smoothstep(0.85, 0.18, fill) * 0.42;
    rgb = mix(rgb, snowCol, cov);
  }

  // 5) Yağmur & bahar erimesi ıslaklığı: koyulaşan nemli patika + yumuşak su parıltısı
  float effWet = clamp(max(uWetness, thawWet), 0.0, 1.0);
  if (effWet > 0.01) {
    float wet = effWet * (0.42 + 0.58 * mask.g);
    rgb *= (1.0 - wet * 0.20);
    float rip = vnoise(wp * 0.082 + vec2(-uTime * 0.85, uTime * 1.15));
    float spec = smoothstep(0.74, 0.95, rip * 0.62 + n2 * 0.38) * wet * (0.18 + 0.16 * mask.g);
    rgb += vec3(0.60, 0.73, 0.87) * spec;
  }

  // 6) Soft-Knee meşale ışık havuzu: karda kör edici beyaz patlama SIFIR, sıcak kehribar parlar!
  if (uTorchCount > 0) {
    vec3 tSafe = torchLight / (vec3(1.0) + torchLight * 1.05);
    float lumaG = dot(rgb, vec3(0.299, 0.587, 0.114));
    float headroom = clamp(1.06 - lumaG * 0.74, 0.22, 1.0);
    float contrastBoost = 0.28 + 0.34 * uSnow + 0.30 * effWet;
    rgb += tSafe * contrastBoost * headroom;
    rgb = mix(rgb, rgb * vec3(1.04, 0.92, 0.77) + vec3(0.11, 0.045, 0.01), clamp(torchHeat * uSnow * 0.30, 0.0, 0.30));
  }

  rgb *= outTint.rgb;
  gl_FragColor = vec4(clamp(rgb, 0.0, 1.0) * colA.a, colA.a);
}
`;

export class SeasonGroundPipeline extends Phaser.Renderer.WebGL.Pipelines.SinglePipeline {
  constructor(game) {
    super({ game, fragShader: GROUND_FRAG });
    this.climate = null;
    this.nextGlTex = null;
    this.maskGlTex = null;
    this.maxTorches = MAX_GROUND_TORCHES;
    this.torchesFlat = new Float32Array(MAX_GROUND_TORCHES * 4);
    this.torchCount = 0;
    this._frameId = -1;
    this._boundNext = null;
    this._boundMask = null;
  }

  onActive() {
    this._boundNext = null;
    this._boundMask = null;
  }

  onRebind() {
    this._boundNext = null;
    this._boundMask = null;
  }

  onBind(gameObject) {
    if (this.vertexCount > 0) this.flush();
    const gl = this.gl;
    const c = this.climate;
    if (!c) return;

    const frame = this.game.loop.frame;
    if (this._frameId !== frame) {
      this._frameId = frame;
      this.set1i('uNextSampler', 1);
      this.set1i('uMaskSampler', 2);
      this.set1f('uBlend', c.blend);
      this.set1f('uSnow', c.snow);
      this.set1f('uThaw', c.thaw);
      this.set1f('uFrost', c.frost);
      this.set1f('uWetness', c.wetness);
      this.set1f('uTime', this.game.loop.time * 0.001);
    }

    const nextTex = this.nextGlTex || gameObject?.texture?.source?.[0]?.glTexture?.webGLTexture;
    const maskTex = this.maskGlTex || nextTex;
    let switched = false;
    if (nextTex && (c.blend > 0.002 || !this._boundNext) && this._boundNext !== nextTex) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, nextTex);
      this._boundNext = nextTex;
      switched = true;
    }
    if (maskTex && this._boundMask !== maskTex) {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, maskTex);
      this._boundMask = maskTex;
      switched = true;
    }
    if (switched) gl.activeTexture(gl.TEXTURE0);

    const gx = gameObject ? gameObject.x : 0;
    const gy = gameObject ? gameObject.y : 0;
    const gw = gameObject ? gameObject.displayWidth : 2300;
    const gh = gameObject ? gameObject.displayHeight : 2160;
    this.set4f('uGroundRect', gx, gy, gw, gh);

    const limit = Math.min(MAX_GROUND_TORCHES, Math.max(0, this.maxTorches));
    const n = limit > 0 ? c.fillTorchesForView(gx, gy, gw, gh, this.torchesFlat, limit) : 0;
    this.set1i('uTorchCount', n);
    if (n > 0) this.set4fv('uTorches', this.torchesFlat);
  }
}

// ---------------------------------------------------------------- Sprite Fiziksel AO-Korumalı Kar + Meşale Shader'ı
// rg_snow_v2 (uObjFlags.w < 0): RG = yatay normal, B = Cycles Height×AO×UpGate (kayıpsız doğrusal PNG), A = objMask
// Legacy v1  (uObjFlags.w > 0): RGB = (nx, ny, nz), A = objMask (birlik sprite sheet'leriyle tam uyumlu!)
const SNOW_SPRITE_FRAG = `
precision mediump float;
uniform sampler2D uMainSampler;
uniform sampler2D uNormalSampler;
uniform float uSnow;
uniform float uThaw;
uniform float uWetness;
uniform float uAutumn;
uniform float uTime;
uniform vec4 uObjPos;   // x, y, dispW, dispH
uniform vec4 uObjUV;    // u0, v0, du, dv
uniform vec4 uObjFlags; // flipSign (-1/1), isFoliage, isUnit, signedSnowMul (<0 => rg_snow_v2)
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

  // Phaser 3 standart tint / tintFill desteği (vuruş parlaması, yanma, hasar kırmızı parlaması bozulmaz!)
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

  // Açık havada ve meşale menzili dışındaysa normal doku okumayı ve tüm iklim matematiğini atla!
  if (uSnow < 0.01 && uWetness < 0.015 && (uAutumn < 0.015 || uObjFlags.y < 0.5) && uTorchCount == 0) {
    gl_FragColor = color;
    return;
  }

  // Önçarpımsız saf renk
  float alpha = color.a;
  vec3 rgb = alpha > 0.004 ? (color.rgb / alpha) : vec3(0.0);

  vec4 nSample = texture2D(uNormalSampler, outTexCoord);
  float objMask = nSample.a; // Gölge piksellerinde 0.0 → gölgeye ASLA kar düşmez!

  if (objMask > 0.05) {
    // WebGL UNPACK_PREMULTIPLY_ALPHA_WEBGL=true olduğundan normal kanalını un-premultiply et!
    vec3 nRaw = clamp(nSample.rgb / max(objMask, 0.004), 0.0, 1.0);
    vec2 localUV = (outTexCoord - uObjUV.xy) / max(vec2(0.0001), uObjUV.zw);
    vec2 wp = uObjPos.xy + (localUV - vec2(0.5, 0.78)) * uObjPos.zw;

    // v2 (kayıpsız doğrusal RG + B=Height×AO×UpGate) vs v1 (eski RGB normal) ayrımı
    float isV2 = step(0.0, -uObjFlags.w);
    float snowMul = abs(uObjFlags.w);
    vec3 N;
    float bakedSnowMask;
    if (isV2 > 0.5) {
      float nx = (nRaw.r * 2.0 - 1.0) * uObjFlags.x;
      float ny = nRaw.g * 2.0 - 1.0;
      float nz = sqrt(max(0.0, 1.0 - min(1.0, nx * nx + ny * ny)));
      N = vec3(nx, ny, nz);
      bakedSnowMask = nRaw.b; // Dikey duvarda/saçak altında 0.0, ground_pad'de ~0.14, çatı/tepelerde ~0.85..1.0!
    } else {
      N = normalize(vec3(
        (nRaw.r * 2.0 - 1.0) * uObjFlags.x,
        nRaw.g * 2.0 - 1.0,
        nRaw.b * 2.0 - 1.0
      ));
      bakedSnowMask = smoothstep(0.97, 0.74, localUV.y) * 0.40 + 0.60;
    }

    // 1) Sonbahar: yeşil yapraklı ağaç/çalı tonlarını sıcak kehribar-kızıla kaydır
    if (uAutumn > 0.02 && uObjFlags.y > 0.5) {
      float greenness = clamp((rgb.g - max(rgb.r, rgb.b) * 0.88) * 3.8, 0.0, 1.0);
      vec3 autCol = vec3(rgb.g * 1.25 + 0.08, rgb.g * 0.62 + 0.02, rgb.b * 0.35);
      rgb = mix(rgb, autCol, greenness * uAutumn * 0.72);
    }

    // 1b) Kış: çam/kozalaklı iğne yapraklarını canlı yaz yeşilinden serin kırağılı kuzey tonuna çek
    if (uObjFlags.y > 0.5 && uSnow > 0.02) {
      float fLuma = dot(rgb, vec3(0.299, 0.587, 0.114));
      vec3 frostNeedles = vec3(fLuma * 0.80, fLuma * 0.93, fLuma * 1.05);
      rgb = mix(rgb, frostNeedles, smoothstep(0.0, 0.65, uSnow) * 0.50 * smoothstep(0.08, 0.65, tex.a));
    }

    // 2) Yakın meşale ışığı (normal tabanlı) + ısı erimesi
    vec3 tLight = vec3(0.0);
    float tHeat = 0.0;
    if (uTorchCount > 0) {
      for (int i = 0; i < ${MAX_SPRITE_TORCHES}; i++) {
        if (i >= uTorchCount) break;
        vec4 t = uTorches[i];
        vec2 dv = wp - t.xy;
        dv.y *= 1.4;
        float r = max(1.0, t.z);
        float rCut = r * 1.3;
        float d2 = dot(dv, dv);
        if (d2 < rCut * rCut) {
          float d = sqrt(d2) / r;
          float k = clamp(1.0 - d, 0.0, 1.0);
          float att = k * k * t.w;
          vec3 L = normalize(vec3(-dv.x, -dv.y, 65.0));
          float ndl = 0.42 + 0.58 * max(0.0, dot(N, L));
          tLight += vec3(1.0, 0.50, 0.16) * att * ndl;
          tHeat += clamp(1.0 - d * 1.15, 0.0, 1.0) * t.w;
        }
      }
      tHeat = clamp(tHeat, 0.0, 1.0);
    }

    // 3) Fiziksel AO-Korumalı Kar Birikimi + Bahar Erimesi Senkronizasyonu + Alpha Fringing Koruması
    // Bahar erimesinde güneşli ön çatılar (N.y > 0) zeminle eşzamanlı yumuşakça çözülür
    float thawMelt = uThaw * (0.18 + 0.16 * max(0.0, N.y));
    float snowAmt = clamp(uSnow * snowMul - tHeat * 0.56 - thawMelt, 0.0, 1.0);
    float snowCov = 0.0;
    if (snowAmt > 0.012) {
      float slopeLo = uObjFlags.y > 0.5 ? 0.05 : 0.16;
      float slopeHi = uObjFlags.y > 0.5 ? 0.56 : 0.72;
      // Rüzgâr sürüklemesi: Ana Kule ön kiremitlerine yumuşak kar tozu verip bıçak çizgisini kaldırır
      float windDrift = max(0.0, N.y) * 0.11;
      float upSlope = smoothstep(slopeLo, slopeHi, N.z + windDrift);
      float heightBias = uObjFlags.z > 0.5
        ? (smoothstep(0.78, 0.18, localUV.y) * 0.28 + 0.72)
        : bakedSnowMask;

      ${IS_MOBILE
        ? 'float fn = vnoise(wp * 0.14 + vec2(3.1, 7.4)); float glint = 0.0;'
        : 'float fn = vnoise(wp * 0.13 + vec2(3.1, 7.4)) * 0.65 + vnoise(wp * 0.34) * 0.35; float glint = smoothstep(0.87, 0.98, vnoise(wp * 0.30 + uTime * 0.14)) * 0.08;'}

      float thresh = mix(0.85, 0.14, snowAmt);
      // Yarı saydam kenarlarda (yeni yumuşak ground_pad & çam iğnesi) beyaz hale (alpha fringing) ÖNLEMİ!
      float edgeSoft = smoothstep(0.05, 0.65, tex.a) * smoothstep(0.06, 0.55, objMask);
      // v2 dikey duvar & saçak altı koruma kapısı: bakedSnowMask ≈ 0 ise 8-bit quantization lekesi ASLA çıkmaz!
      float maskGate = isV2 > 0.5 ? smoothstep(0.02, 0.24, bakedSnowMask) : 1.0;

      snowCov = smoothstep(thresh, thresh + 0.34, upSlope * heightBias + (fn - 0.36) * 0.38)
              * smoothstep(0.0, 0.22, snowAmt)
              * edgeSoft
              * maskGate;

      // Orijinal Cycles AO/derz derinliğini koru (Okçu Kulesi & Taş Duvar asla tebeşir gibi silinmez!)
      float baseLuma = dot(rgb, vec3(0.299, 0.587, 0.114));
      float detailAO = clamp(baseLuma * 0.88 + 0.52, 0.50, 1.02);
      // Cycles SUNB ile hizalı kuzey-batı güneş + serin fiyort gökyüzü gölgesi (ground_winter.webp'ye kalibre!)
      vec3 sunDir = normalize(vec3(-0.48, -0.44, 0.76));
      float sunLit = smoothstep(0.14, 0.88, dot(N, sunDir) * 0.5 + 0.5);
      vec3 snowCol = mix(vec3(0.61, 0.71, 0.84), vec3(0.89, 0.93, 0.98), sunLit) * detailAO + glint;

      float maxOp = uObjFlags.y > 0.5 ? 0.84 : 0.79;
      rgb = mix(rgb, snowCol, clamp(snowCov * maxOp, 0.0, maxOp));
    }

    // 4) Yağmur + bahar erimesi ıslak parlaması (karın çözüldüğü kiremit, taş ve zırhlarda)
    float effWet = max(uWetness, uThaw * smoothstep(0.01, 0.55, uSnow) * 0.50);
    if (effWet > 0.02) {
      float wetSpec = smoothstep(0.36, 0.88, N.z) * (1.0 - snowCov) * effWet;
      rgb = rgb * (1.0 - effWet * 0.08) + vec3(0.54, 0.68, 0.84) * wetSpec * 0.16;
    }

    // 5) Soft-Knee dinamik meşale aydınlatması: beyaz karda kör edici patlama SIFIR, sıcak kehribar-altın parlar!
    if (uTorchCount > 0) {
      vec3 tSafe = tLight / (vec3(1.0) + tLight * 1.15);
      float lumaNow = dot(rgb, vec3(0.299, 0.587, 0.114));
      float headroom = clamp(1.06 - lumaNow * 0.78, 0.20, 1.0);
      float tBoost = 0.26 + 0.34 * uSnow + 0.26 * effWet;
      rgb += tSafe * tBoost * headroom;
      // Parlak kar üstünde yumuşak altın-kehribar yansıması
      float edgeWarm = smoothstep(0.08, 0.65, tex.a);
      rgb = mix(rgb, rgb * vec3(1.04, 0.92, 0.76) + vec3(0.13, 0.055, 0.012), clamp(tHeat * uSnow * 0.34 * edgeWarm, 0.0, 0.34));
    }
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
    this._frameId = -1;
    this._boundNormalTex = null;
  }

  onActive() {
    this._boundNormalTex = null;
  }

  onRebind() {
    this._boundNormalTex = null;
  }

  ensureFallbackNormal() {
    if (this.fallbackNormalTex) return this.fallbackNormalTex;
    const gl = this.gl;
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, t);
    // Varsayılan v1 normal: düz yukarı (0.5, 0.5, 0.92, 1.0)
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

    const frame = this.game.loop.frame;
    if (this._frameId !== frame) {
      this._frameId = frame;
      this.set1i('uNormalSampler', 1);
      this.set1f('uSnow', c.snow);
      this.set1f('uThaw', c.thaw);
      this.set1f('uWetness', c.wetness);
      this.set1f('uAutumn', c.autumn);
      this.set1f('uTime', this.game.loop.time * 0.001);
    }

    let nGl = null;
    if (gameObject && gameObject._normalKey) {
      const tex = c.scene.textures.list[gameObject._normalKey];
      nGl = tex?.source?.[0]?.glTexture?.webGLTexture || null;
    }
    const targetNormal = nGl || this.ensureFallbackNormal();
    if (this._boundNormalTex !== targetNormal) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, targetNormal);
      gl.activeTexture(gl.TEXTURE0);
      this._boundNormalTex = targetNormal;
    }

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
    const flags = gameObject?._snowMeta || DEFAULT_SNOW_META;
    const useV2 = nGl && flags.nfmt === 2;
    const signedMul = useV2 ? -Math.abs(flags.mul) : Math.abs(flags.mul);

    this.set4f('uObjPos', wx, wy, dw, dh);
    this.set4f('uObjUV', u0, v0, du, dv);
    this.set4f('uObjFlags', flipSign, flags.foliage, flags.unit, signedMul);

    const n = c.fillTorchesNear(wx, wy, this.torchesFlat, MAX_SPRITE_TORCHES);
    this.set1i('uTorchCount', n);
    if (n > 0) this.set4fv('uTorches', this.torchesFlat);
  }
}

// ---------------------------------------------------------------- ClimateController: 4 Mevsim + Meşaleler + Histerezisli Pipeline Anahtarı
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

    // Tüm sprite ve birlik normal haritaları (v2: kayıpsız doğrusal PNG; v1: eski WebP)
    for (const [key, s] of Object.entries(M.sprites || {})) {
      if (s.normal) scene.load.image(key + '_n', s.normal);
    }
    for (const [key, u] of Object.entries(M.units || {})) {
      if (u.normal) scene.load.image('u_' + key + '_n', u.normal);
    }

    // Prosedürel Cycles 20 kare meşale alevi + Additive ışık halesi + 4 mevsim GPU hava atlası
    const tf = M.fx?.torch_flame;
    if (tf?.atlas && tf?.json) scene.load.atlas('torch_flame', tf.atlas, tf.json);
    if (M.fx?.torch_glow?.file) scene.load.image('torch_glow', M.fx.torch_glow.file);
    // Blender: elde tutulan meşale (sap + demir kafes + alev, kendi ışığıyla aydınlanmış) + atlının kare kare el izi
    const th = M.fx?.torch_held;
    if (th?.atlas && th?.json) scene.load.atlas('torch_held', th.atlas, th.json);
    if (M.fx?.knight_hand) scene.load.json('knight_hand', M.fx.knight_hand);
    const sa = M.fx?.snow_atlas;
    if (sa?.atlas && sa?.json) scene.load.atlas('snow_atlas', sa.atlas, sa.json);
  }

  constructor(scene) {
    this.scene = scene;
    this.season = 'spring';
    this.nextSeason = 'summer';
    this.blend = 0;
    this.snow = 0;
    this.thaw = 0;
    this.frost = 0;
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
    this.torches = []; // { x, y, radius, baseInt, phase, curInt, world, gl, flame, objs: [] }
    this.activeTorches = [];
    this.activeWorld = 'base';
    this.torchGroups = new Map();
    this.isWebGL = !!(scene.renderer && scene.renderer.pipelines);

    // Histerezisli SnowAcc ↔ MultiPipeline yönetimi (açık havada draw-call %60+ tasarruf!)
    this._climateShaderOn = false;
    this._managedSprites = []; // { spr, alwaysShader }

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

  /** Normal anahtarının manifestteki formatını (v2 kayıpsız doğrusal PNG vs v1 WebP) çözer. */
  _normalFmtOf(normalKey) {
    if (!normalKey || normalKey.startsWith('u_')) return 1;
    const baseKey = normalKey.endsWith('_n') ? normalKey.slice(0, -2) : normalKey;
    return store.manifest?.sprites?.[baseKey]?.nfmt === 2 ? 2 : 1;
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

  /** Termal koruyucu için zemin meşale sayısını uyarlar. */
  setMaxGroundTorches(n) {
    if (this.groundPipe) this.groundPipe.maxTorches = Math.min(MAX_GROUND_TORCHES, Math.max(0, n));
  }

  /** Herhangi bir bina, ağaç, duvar, kamp veya birlik sprite'ına kar + meşale shader'ı takar.
   *  Açık kuru havada meşalesiz sprite'lar otomatik MultiPipeline batch'inde kalır (sıfır flush!). */
  attachSprite(spr, normalKey, opts = {}) {
    if (!spr || !this.isWebGL || !this.snowPipe) return spr;
    const nfmt = this._normalFmtOf(normalKey);
    const alwaysShader = !!opts.alwaysShader || (!opts.unit && !opts.foliage && (opts.nearTorch || false));
    spr._normalKey = normalKey;
    spr._snowMeta = {
      foliage: opts.foliage ? 1.0 : 0.0,
      unit: opts.unit ? 1.0 : 0.0,
      mul: opts.snowMul ?? 1.0,
      nfmt,
    };
    if (!alwaysShader) {
      this._managedSprites.push(spr);
      if (this._managedSprites.length > 420) this._pruneManaged();
    }
    if (alwaysShader || this._climateShaderOn) {
      spr.setPipeline('SnowAcc');
    } else {
      spr.resetPipeline();
    }
    return spr;
  }

  /** Sprite texture değiştiğinde (ör. kule hasar durumu) normal anahtarını ve formatını günceller. */
  setSpriteNormal(spr, normalKey) {
    if (!spr) return;
    spr._normalKey = normalKey;
    if (spr._snowMeta) spr._snowMeta.nfmt = this._normalFmtOf(normalKey);
  }

  _pruneManaged() {
    const alive = [];
    for (let i = 0; i < this._managedSprites.length; i++) {
      const s = this._managedSprites[i];
      if (s && s.scene && s.active) alive.push(s);
    }
    this._managedSprites = alive;
  }

  /** Histerezisli (Schmitt trigger) SnowAcc ↔ MultiPipeline geçişi — yalnızca eşik geçildiğinde tek sefer çalışır. */
  _syncSpritePipelines() {
    const drive = Math.max(this.snow, this.wetness, this.autumn, this.frost);
    const want = this._climateShaderOn ? (drive >= SHADER_OFF_THRESH) : (drive > SHADER_ON_THRESH);
    if (want === this._climateShaderOn) return;
    this._climateShaderOn = want;
    const alive = [];
    for (let i = 0; i < this._managedSprites.length; i++) {
      const spr = this._managedSprites[i];
      if (!spr || !spr.scene || !spr.active) continue;
      if (want) spr.setPipeline('SnowAcc');
      else spr.resetPipeline();
      alive.push(spr);
    }
    this._managedSprites = alive;
  }

  /** Canlı 20 kare Cycles meşale alevi + yumuşak sıcak ışık halesi + ısı kaynağı ekler. */
  addTorch(groupKey, x, y, depth, opts = {}) {
    const scale = opts.scale ?? 0.34;
    const radius = opts.radius ?? 195;
    const baseInt = opts.intensity ?? 1.0;
    const world = opts.world || (x >= 3000 ? 'arena' : 'base');
    const objs = [];
    const glowKey = this.scene.textures.exists('torch_glow') ? 'torch_glow' : 'glow';
    const gl = this.scene.add.image(x, y - 6 * scale, glowKey)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xffaa52)
      .setDepth(depth + 0.25)
      .setScale(scale * (glowKey === 'torch_glow' ? 1.25 : 2.0))
      .setAlpha(0.46);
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
      x, y, radius, baseInt, world,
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
    this._syncTorchVis(rec);
    if (this._isTorchWorldActive(rec)) this.activeTorches.push(rec);
    return rec;
  }

  _isTorchWorldActive(tr) {
    return this.activeWorld === 'all' || tr.world === this.activeWorld;
  }

  _syncTorchVis(tr) {
    const on = this._isTorchWorldActive(tr);
    for (const o of tr.objs) {
      if (!o || !o.scene) continue;
      const vis = on && !o._fogHidden;
      if (o.visible !== vis) o.setVisible(vis);
    }
    if (tr.flame && tr.flame.anims) {
      const shouldPlay = on && !tr.flame._fogHidden;
      if (shouldPlay && tr.flame.anims.isPaused) tr.flame.anims.resume();
      else if (!shouldPlay && !tr.flame.anims.isPaused) tr.flame.anims.pause();
    }
  }

  /** Aktif dünyaya göre (base / arena / split) ekran dışı dünyanın meşale animasyonlarını ve döngüsünü uyutur. */
  setActiveWorld(mode) {
    const w = mode === 'split' ? 'all' : (mode === 'arena' || mode === 'cine' ? 'arena' : 'base');
    this.activeWorld = w;
    this.activeTorches = [];
    for (let i = 0; i < this.torches.length; i++) {
      const tr = this.torches[i];
      this._syncTorchVis(tr);
      if (this._isTorchWorldActive(tr)) this.activeTorches.push(tr);
    }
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
    this.activeTorches = this.activeTorches.filter((t) => !rm.has(t));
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

  /** Sunucudan gelen climate nesnesini alır ve deterministik hedefleri günceller. */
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
    // Deterministik bahar erimesi ve erken kırağı (sunucu göndermese bile season+snow'dan güvenle hesaplanır)
    this._tThaw = cl.thaw !== undefined
      ? cl.thaw
      : ((this.season === 'spring' && this._tSnow > 0.005) ? Math.min(1, 0.28 + (1 - Math.min(1, this._tSnow)) * 0.72) : 0);
    this._tFrost = cl.frost !== undefined
      ? cl.frost
      : (this.season === 'winter' ? Math.min(1, 0.55 + this.prog * 0.45) : (this.season === 'spring' ? Math.min(1, this._tSnow * 1.4) : 0));

    const b = cl.blend || 0;
    this._tSummer = this.season === 'summer' ? (1.0 - b) : (this.nextSeason === 'summer' ? b : 0.0);
    this._tAutumn = this.season === 'autumn' ? (1.0 - b) : (this.nextSeason === 'autumn' ? b : 0.0);
    // Zemin kış ağırlığı hedefi ham sunucu blend'inden hesaplanır ve kendi başına süzülür: süzülen 'blend'
    // mevsim sınırında 1 → 0'a atlatıldığı için (sonbahar → kış) nehir shader'ında küçük bir sıçrama oluyordu
    this._tWinterGround = this.season === 'winter' ? (1.0 - b) : (this.nextSeason === 'winter' ? b : 0.0);

    // İlk senkronizasyonda anında doğru başlangıç değerine otur (ör. maça kışın ortasında girildiğinde)
    if (!this._syncedOnce) {
      this._syncedOnce = true;
      this.blend = this._tBlend;
      this.snow = this._tSnow;
      this.thaw = this._tThaw;
      this.frost = this._tFrost;
      this.wetness = this._tWet;
      this.summer = this._tSummer;
      this.autumn = this._tAutumn;
      this.winterGround = this._tWinterGround;
      this._syncSpritePipelines();
    }
    if (seasonChanged) this.syncGroundTextures();
  }

  /** Kare güncellemesi: iklim değerlerini ultra-yumuşak süzerek histerezisli pipeline anahtarını ve meşale titreşimini yönetir. */
  update(timeMs, dt) {
    const k = Math.min(1, dt * 0.55);
    if (this._tBlend !== undefined) {
      if (this._tBlend < this.blend - 0.5) this.blend = this._tBlend;
      else this.blend += (this._tBlend - this.blend) * Math.min(1, dt * 0.65);
    }
    if (this._tSnow !== undefined) this.snow += (this._tSnow - this.snow) * k;
    if (this._tThaw !== undefined) this.thaw += (this._tThaw - this.thaw) * k;
    if (this._tFrost !== undefined) this.frost += (this._tFrost - this.frost) * k;
    if (this._tWet !== undefined) this.wetness += (this._tWet - this.wetness) * k;
    if (this._tSummer !== undefined) this.summer += (this._tSummer - this.summer) * k;
    if (this._tAutumn !== undefined) this.autumn += (this._tAutumn - this.autumn) * k;
    if (this._tWinterGround !== undefined) this.winterGround = (this.winterGround ?? this._tWinterGround) + (this._tWinterGround - (this.winterGround ?? this._tWinterGround)) * Math.min(1, dt * 0.65);

    if (this.isWebGL) this._syncSpritePipelines();

    // Meşale titreşimi: karda aşırı beyaz patlamayı engellemek için glow alfası sıcak kehribar tavanda tutulur!
    const t = timeMs * 0.001;
    const shaderBoost = 0.86 + this.snow * 0.24 + this.wetness * 0.22;
    const glowCap = 0.52 - this.snow * 0.10; // Parlak karda ADD halesi yumuşak amber kalır, asla #FFF patlamaz!
    const list = this.activeTorches;
    for (let i = 0; i < list.length; i++) {
      const tr = list[i];
      if (tr.gl && tr.gl._fogHidden) continue;
      const f = 0.87
        + 0.10 * Math.sin(t * 9.4 + tr.phase)
        + 0.06 * Math.sin(t * 17.3 + tr.phase * 1.7)
        + 0.03 * Math.cos(t * 27.1 + tr.phase * 0.6);
      tr.curInt = tr.baseInt * f * shaderBoost;
      if (tr.gl && tr.gl.active) {
        tr.gl.setAlpha(Math.min(glowCap, 0.36 * f * (0.95 + this.wetness * 0.18)));
        tr.gl.setScale(tr.baseGlowScale * (0.93 + 0.10 * f));
      }
    }

    // Nehir shader'ına 4 mevsim + zemin kış ağırlığı (winterGround) + bahar erimesi (thaw) aktar → 0 kıyı dikişi!
    const rPipe = this.scene.renderer?.pipelines?.get?.('River');
    if (rPipe && rPipe.setClimate) {
      const winterGround = this.winterGround ?? 0;
      rPipe.setClimate(this.snow, this.wetness, this.summer, this.autumn, winterGround, this.thaw);
    }
  }

  /** Zemin shader'ına yalnız ekrandaki (kamera worldView ∩ zemin) görünür meşaleleri gönderir. */
  fillTorchesForView(gx, gy, gw, gh, outArr, maxN) {
    const list = this.activeTorches;
    if (!list.length) return 0;
    const pad = 260;
    let x0 = gx - pad;
    let y0 = gy - pad;
    let x1 = gx + gw + pad;
    let y1 = gy + gh + pad;

    const cams = this.scene.cameras?.cameras;
    if (cams && cams.length) {
      let vx0 = Infinity;
      let vy0 = Infinity;
      let vx1 = -Infinity;
      let vy1 = -Infinity;
      for (let i = 0; i < cams.length; i++) {
        const c = cams[i];
        if (!c.visible) continue;
        const v = c.worldView;
        if (v.width <= 0 || v.height <= 0) continue;
        if (v.x < vx0) vx0 = v.x;
        if (v.y < vy0) vy0 = v.y;
        if (v.right > vx1) vx1 = v.right;
        if (v.bottom > vy1) vy1 = v.bottom;
      }
      if (vx1 > vx0) {
        x0 = Math.max(x0, vx0 - pad);
        y0 = Math.max(y0, vy0 - pad);
        x1 = Math.min(x1, vx1 + pad);
        y1 = Math.min(y1, vy1 + pad);
      }
    }
    if (x1 <= x0 || y1 <= y0) return 0;

    let n = 0;
    for (let i = 0; i < list.length && n < maxN; i++) {
      const tr = list[i];
      if (tr.gl && tr.gl._fogHidden) continue;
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
    const list = this.activeTorches;
    if (!list.length) return 0;
    let n = 0;
    for (let i = 0; i < list.length && n < maxN; i++) {
      const tr = list[i];
      if (tr.gl && tr.gl._fogHidden) continue;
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
