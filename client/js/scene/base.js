// Kuşbakışı sahnesinin ortak sabitleri ve küçük yardımcıları (scene.js ve scene/*.js kullanır)
import { store } from '../store.js';

export const WORLD_SCALE = 5;
export const ISO_ELLIPSE = 0.62;
// Birlik sprite'ları 1/k ölçekte: dünya pikselinde metre başına PPU1 = 48·√2 (art/build_assets.py)
export const UNIT_PPU = 48 * Math.SQRT2;
export const FORM_ISO_Y = 0.82;
export const MIN_BUILD_ZOOM = 0.10;

// GPU Seçici Hanedan Renk Gölgelendiricisi (Phaser 3.90 WebGL MultiPipeline):
// Blender `_blue` takım kumaşını, kalkanını, kale çatısını ve sancağını sıfır ek VRAM ile
// her oyuncunun sunucu-otoriteli kanonik `p.color` rengine çevirir (çelik zırh, deri, ahşap ve ten %100 korunur!).
//
// Aynı çizimde görsel sınıfı da taşınır: sprite.tintFill bir sayıdır (FX_* + kesir), tepe verisiyle gider, ek çizim açmaz.
//   0/1/2 Phaser'ın kendi anlamı (çarpma, parlama, düz renk). Kesir kısmı birimde ton farkı, yapıda is deseninin tohumu.
export const FX_UNIT = 4;        // birim, takım renkli
export const FX_HEAVY = 5;       // ağır zırhlı birim (Şövalye): çeliği koyu, Kılıçlı'dan ayrılsın
export const FX_WILD = 6;        // takım rengi olmayan birim/efekt (kurt, gölge, duman)
export const FX_STRUCT = 7;      // yapı: +1 hasarlı, +2 ağır hasarlı
export const FX_ABANDONED = 10;  // sahipsiz yapı: +1, +2 aynı
export const FX_ZEMIN = 3.5;      // çevrenin yere yapışık kısmı: karın örttüğü yerde haritanın kendi karı görünür
export const FX_YER = 3;          // yerleşim çevresi (toprak, patika, eşya): kenar koyuluğu yok, uzakta söner
export const FX_PLAIN = 13;      // takım rengi olmayan yapı (duvar, kurt ini): +1, +2 aynı
// Şövalye ağır zırhlıdır: Kılıçlı'dan belirgin iri durur (yalnız görüntü)
export const KIND_SCALE = { paladin: 1.13 };
export const TEAM_COLOR_FS = [
  '#define SHADER_NAME TEAM_COLOR_FS',
  '#ifdef GL_FRAGMENT_PRECISION_HIGH',
  'precision highp float;',
  '#else',
  'precision mediump float;',
  '#endif',
  'uniform sampler2D uMainSampler[%count%];',
  'varying vec2 outTexCoord;',
  'varying float outTexId;',
  'varying float outTintEffect;',
  'varying vec4 outTint;',
  'uniform vec3 uNightMul;',
  'uniform float uRimDark;',   // gündüz/kar: siluetin iç kenarındaki koyuluk
  'uniform vec3 uRimLight;',   // gece: siluetin iç kenarına düşen soluk ay ışığı
  'uniform float uNight;',     // 0 gündüz … 1 gece
  'uniform float uTime;',
  'uniform float uYer;',       // yerleşim çevresinin saydamlığı (uzak bakışta söner)
  'uniform vec2 uMevsim;',     // x: sonbahar, y: kar (haritanın geçişiyle birlikte)
  'float gSoft;',
  // Mip zincirinden iki okuma: hafif keskin renk + bulanık alfa (kenarın ekrandaki kalınlığı yakınlıktan bağımsız)
  'vec4 readSprite(sampler2D s, vec2 uv) {',
  '  gSoft = texture2D(s, uv, 2.0).a;',
  '  return texture2D(s, uv, -0.9);',
  '}',
  '#define texture2D(s, uv) readSprite(s, uv)',
  'vec3 rgb2hsv(vec3 c) {',
  '  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);',
  '  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));',
  '  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));',
  '  float d = q.x - min(q.w, q.y);',
  '  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 1.0e-5)), d / (q.x + 1.0e-5), q.x);',
  '}',
  'vec3 hsv2rgb(vec3 c) {',
  '  vec3 p = abs(fract(c.xxx + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);',
  '  return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);',
  '}',
  'float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }',
  'float noise(vec2 p) {',
  '  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
  '  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);',
  '}',
  'void main() {',
  '  vec4 texture;',
  '  %forloop%',
  '  if (outTintEffect == 2.0) {',
  '    gl_FragColor = vec4(outTint.bgr * outTint.a, outTint.a);',
  '    return;',
  '  }',
  '  float a = texture.a;',
  '  if (a < 0.004) {',
  '    gl_FragColor = vec4(0.0);',
  '    return;',
  '  }',
  '  vec3 src = min(texture.rgb / a, vec3(1.0));',
  '  vec3 teamRgb = outTint.bgr;',
  '  if (outTintEffect == 1.0) {',
  '    vec3 filled = mix(src, teamRgb, a) * uNightMul;',
  '    gl_FragColor = vec4(filled * (a * outTint.a), a * outTint.a);',
  '    return;',
  '  }',
  '  float fx = floor(outTintEffect + 0.01);',
  '  float seed = max(0.0, outTintEffect - fx);',
  '  vec3 hsv = rgb2hsv(src);',
  '  vec3 col;',
  '  float mask = 0.0;',
  '  if (fx == 6.0 || fx > 12.5) {',
  '    col = src * teamRgb;',
  '  } else {',
  '    float hDist = abs(hsv.x - 0.605);',
  '    hDist = min(hDist, 1.0 - hDist);',
  '    float hueMask = 1.0 - smoothstep(0.085, 0.148, hDist);',
  // Güneş gören kiremit/kumaş soluk mavidir (doygunluk 0,2–0,3), gölgedeki taş ise koyu ve mavimsidir: eşik parlaklığa göre kayar
  '    float lit = fx > 6.5 ? smoothstep(0.26, 0.56, hsv.z) : 0.0;',
  '    float satMask = fx > 6.5 ? smoothstep(mix(0.52, 0.08, lit), mix(0.72, 0.21, lit), hsv.y) : fx == 3.0 ? smoothstep(0.50, 0.68, hsv.y) : smoothstep(0.18, 0.36, hsv.y);',
  '    float blueDom = smoothstep(0.025, 0.11, src.b - max(src.r, src.g * 0.94));',
  '    if (fx > 6.5) blueDom *= smoothstep(0.05, 0.13, src.b - src.r);',
  '    mask = hueMask * satMask * blueDom;',
  '    vec3 tHsv = rgb2hsv(teamRgb);',
  // Soluk kumaş (düşük doygunluk) uzakta griye kaçıyordu: eğri açık tonları takım rengine yaklaştırır
  '    float newSat = clamp(pow(hsv.y, 0.68) * clamp(tHsv.y / 0.70, 0.04, 1.25), 0.0, 0.90);',
  '    float newVal = clamp(hsv.z * mix(0.84, 1.20, tHsv.z), 0.0, 1.0);',
  '    col = mix(src, hsv2rgb(vec3(tHsv.x, newSat, newVal)), mask);',
  '  }',
  // Mevsim: sonbaharda yapının dibindeki ot sararır; kışın renksiz yüzeyler (taş, kar) haritanın soğuk ışığını alır
  '  if (fx == 3.0 || fx > 6.5) {',
  '    float lum = dot(src, vec3(0.30, 0.59, 0.11));',
  '    col = mix(col, vec3(1.42, 0.98, 0.26) * lum * 1.12, smoothstep(0.008, 0.07, src.g - max(src.r, src.b)) * uMevsim.x);',
  '    if (fx == 3.0) { col *= mix(vec3(1.0), vec3(1.07, 0.97, 0.80), uMevsim.x); a *= uYer * (1.0 - uMevsim.y * step(0.25, seed) * smoothstep(0.0, 0.06, src.b - src.r) * smoothstep(0.34, 0.54, lum)); }',
  '    col *= mix(vec3(1.0), vec3(0.88, 0.95, 1.06), uMevsim.y * (1.0 - mask) * (1.0 - smoothstep(0.14, 0.40, hsv.y)));',
  '  }',
  '  float solid = smoothstep(0.60, 0.97, a);',
  '  if (fx > 3.5 && fx < 6.5) {',
  // Birim: Şövalye koyu dövme çelik; her asker çok hafif farklı ton (kopya hissi kırılır)
  '    if (fx == 5.0) col = mix(col, col * vec3(0.56, 0.61, 0.72), (1.0 - smoothstep(0.10, 0.28, hsv.y)) * (1.0 - mask));',
  // Gece ışık haritası her şeyi koyultur: takım kumaşı biraz daha az koyulur ki dost/düşman seçilsin
  '    col *= (0.92 + 0.15 * seed) * (1.0 + uNight * (0.10 + 0.65 * mask));',
  '    col *= mix(vec3(1.05, 1.0, 0.94), vec3(0.96, 1.0, 1.05), fract(seed * 7.0));',
  '  } else if (fx > 6.5) {',
  '    float dmg = fx > 12.5 ? fx - 13.0 : fx > 9.5 ? fx - 10.0 : fx - 7.0;',
  // Pişmiş gölge: biraz daha belirgin, ama dokunun alt/sağ kenarında yumuşakça biter (kesik çizgi kalmaz)
  '    float shade = 1.0 - smoothstep(0.55, 0.92, a);',
  '    vec2 q = clamp((1.0 - outTexCoord) / vec2(0.10, 0.09), 0.0, 1.0);',
  '    a *= mix(1.0, 1.28 * q.x * q.y, shade);',
  '    if (fx > 9.5 && fx < 12.5) col = mix(col, vec3(dot(col, vec3(0.30, 0.55, 0.15))) * vec3(0.90, 0.88, 0.84), 0.72) * 0.86;',
  '    if (dmg > 0.5) {',
  // İs ve yanık: hasar arttıkça yayılır; ağır hasarda is kenarında kor
  '      vec2 np = outTexCoord * vec2(9.0, 8.0) + seed * 57.0;',
  '      float n = noise(np) * 0.62 + noise(np * 2.7) * 0.38;',
  '      float th = dmg > 1.5 ? 0.32 : 0.46;',
  '      n += (noise(np * 7.3) - 0.5) * 0.16;',
  '      float soot = smoothstep(th, th + 0.24, n) * solid;',
  '      col = mix(col, vec3(0.085, 0.072, 0.062) + col * 0.16, soot * 0.92);',
  '      if (dmg > 1.5) {',
  '        col *= 0.88;',
  '        float em = smoothstep(0.80, 0.96, noise(np * 6.3 + 31.0)) * smoothstep(0.70, 0.90, soot);',
  '        col += vec3(0.80, 0.27, 0.07) * em * (0.55 + 0.35 * sin(uTime * 2.6 + n * 40.0 + seed * 20.0));',
  '      }',
  '    }',
  '  }',
  '  float edge = fx > 3.5 ? solid * (1.0 - smoothstep(0.42, 0.90, gSoft)) : 0.0;',
  // Gece pencere ve ocak ışığı sönmez: resimdeki en parlak sıcak noktalar ay ışığına inmez
  '  float lamba = (fx > 6.5 && fx < 9.5) || fx > 12.5 ? uNight * (1.0 - mask) * smoothstep(0.80, 0.96, src.r) * smoothstep(0.16, 0.36, src.r - src.b) : 0.0;',
  '  float runik = fx > 12.5 ? uNight * smoothstep(0.42, 0.80, src.b) * smoothstep(0.16, 0.40, src.b - src.r) : 0.0;',
  // Karın gecesi aydınlıktır (gece karosu parlak): yerdeki taş ve çalı yapı kadar koyulursa karda kara leke gibi durur
  '  vec3 gece = fx == 3.0 ? mix(uNightMul, vec3(1.0), uMevsim.y * (seed > 0.25 ? 0.8 : 0.5)) : uNightMul;',
  '  vec3 finalRgb = col * (1.0 - edge * uRimDark) * mix(mix(gece, vec3(2.1, 1.55, 0.95), lamba), vec3(1.5, 1.8, 2.2), runik) + uRimLight * edge;',
  '  float outA = min(a, 1.0) * outTint.a;',
  '  gl_FragColor = vec4(finalRgb * outA, outA);',
  '}',
].join('\n');

export function createTeamColorPipeline(game) {
  const Multi = window.Phaser?.Renderer?.WebGL?.Pipelines?.MultiPipeline;
  if (!Multi) return null;
  class TeamColorPipeline extends Multi {
    constructor(g) {
      super({ game: g, name: 'TeamColor', fragShader: TEAM_COLOR_FS });
      // Gece: birlik/bina sprite'ları gündüz ışığında render edildi; zemin ise ay ışıklı gece render'ı.
      // Bu çarpan onları zeminle aynı ay ışığı seviyesine indirir (karanlıkta "parlayan asker" olmaz).
      this.nightMul = [1, 1, 1];
      this.snow = 0;
    }
    onPreRender() {
      super.onPreRender?.();
      const m = this.nightMul;
      const night = store.scene?.dayNight?.night || 0;
      this.snow += ((store.season === 'winter' ? 1 : store.season === 'frost' ? 0.5 : 0) - this.snow) * 0.03;
      this.set3f('uNightMul', m[0], m[1], m[2]);
      // Uzakta sprite zaten birkaç piksel: kenar koyuluğu bütün askeri karartmasın
      const z = store.scene?.cameras?.main?.zoom || 1, near = Math.min(1, Math.max(0.25, (z - 0.12) / 0.4));
      this.set1f('uRimDark', (0.42 + 0.16 * this.snow) * (1 - 0.7 * night) * near);
      this.set3f('uRimLight', 0.26 * night, 0.32 * night, 0.44 * night);
      this.set1f('uNight', night);
      this.set1f('uYer', Math.min(1, Math.max(0, (z - 0.13) / 0.05)));
      this.set2f('uMevsim', store.scene?._guzVisual || 0, store.scene?._winterFactorVisual || 0);
      this.set1f('uTime', (this.game.loop.time * 0.001) % 628.3185);
    }
  }
  const pipe = new TeamColorPipeline(game);
  queueSpriteMips(game);
  return pipe;
}

// ---------------------------------------------------------------- mip zinciri
// Atlaslar ekrandakinden 2–9 kat büyük; mip'siz küçültme uzakta pırpır ve kırık siluet üretiyordu. WebGL1 yalnız 2'nin
// kuvveti dokuda mip yapar: doku ekran kartında (bikübik) uygun boya çizilir, UV'ler oransal olduğundan kareler değişmez.
const MIP_KEYS = /^(u_|tower_blue_|b_|kamp_|kurt_|cevre$|sus$|canli$)(?!.*(_n|_kar)$)/;
const pot = (n) => { const up = 2 ** Math.ceil(Math.log2(n)); return n / (up / 2) <= 1.2 ? up / 2 : up; };

const araclar = new WeakMap();       // oyun başına bir çizim programı
function mipAraci(game) {
  const gl = game.renderer?.gl;
  if (!gl) return null;
  if (araclar.has(game)) return araclar.get(game);
  let prog = null, buf = null, uTex, uSize, aPos, tam = null;
  const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const setup = () => {
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, 'attribute vec2 p; varying vec2 uv; void main() { uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }'));
    // Catmull-Rom (16 okuma): büyütme çift doğrusal bulanıklık bırakmaz
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, `precision highp float; varying vec2 uv; uniform sampler2D t; uniform vec2 sz;
      vec4 w(float x) { float x2 = x * x, x3 = x2 * x; return vec4(-0.5 * x3 + x2 - 0.5 * x, 1.5 * x3 - 2.5 * x2 + 1.0, -1.5 * x3 + 2.0 * x2 + 0.5 * x, 0.5 * x3 - 0.5 * x2); }
      vec4 row(vec2 b, float y, vec4 wx) { return texture2D(t, (b + vec2(-0.5, y)) / sz) * wx.x + texture2D(t, (b + vec2(0.5, y)) / sz) * wx.y + texture2D(t, (b + vec2(1.5, y)) / sz) * wx.z + texture2D(t, (b + vec2(2.5, y)) / sz) * wx.w; }
      void main() { vec2 p = uv * sz - 0.5, b = floor(p), f = p - b; vec4 wx = w(f.x), wy = w(f.y);
        vec4 c = clamp(row(b, -0.5, wx) * wy.x + row(b, 0.5, wx) * wy.y + row(b, 1.5, wx) * wy.z + row(b, 2.5, wx) * wy.w, 0.0, 1.0);
        gl_FragColor = vec4(min(c.rgb, vec3(c.a)), c.a); }`));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
    uTex = gl.getUniformLocation(prog, 't'); uSize = gl.getUniformLocation(prog, 'sz'); aPos = gl.getAttribLocation(prog, 'p');
    buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    return true;
  };
  const upgrade = (wrap, w, h) => {
    const W = pot(w), H = pot(h), max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    if (W > max || H > max) return;
    const tex = gl.createTexture(), fb = gl.createFramebuffer();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    tam ??= gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;      // sormak ekran kartını bekletir: hepsi aynı biçimde, bir kez yeter
    if (tam) {
      gl.viewport(0, 0, W, H);
      gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.DEPTH_TEST); gl.disable(gl.STENCIL_TEST); gl.disable(gl.CULL_FACE);
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
      gl.bindTexture(gl.TEXTURE_2D, wrap.webGLTexture);
      gl.uniform1i(uTex, 0); gl.uniform2f(uSize, w, h);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.deleteTexture(wrap.webGLTexture);
      wrap.mipW = W; wrap.mipH = H;
      wrap.webGLTexture = tex;   // bağlam kaybında Phaser kaynaktan yeniden kurar (yalnız mip gider, görüntü kalır)
    } else gl.deleteTexture(tex);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
  };
  /** wrap: Phaser dokusu; bittiğinde boyu 2'nin kuvveti ve küçük boyları hazırdır (mipW, mipH) */
  const kur = (wrap, w, h) => {
    if (!wrap?.webGLTexture || gl.isContextLost()) return;
    const P = game.renderer.pipelines, scissor = gl.isEnabled(gl.SCISSOR_TEST);
    P.clear();
    if (prog && !gl.isProgram(prog)) prog = null;          // bağlam kaybından sonra
    if (prog || setup()) upgrade(wrap, w, h);
    gl.enable(gl.BLEND); if (scissor) gl.enable(gl.SCISSOR_TEST);
    P.rebind();
  };
  araclar.set(game, kur);
  return kur;
}

/** O an var olan atlasları sıraya alır: sonradan inenler için yeniden çağrılır (scene.js _sanatHazir) */
export function queueSpriteMips(game) {
  const gl = game.renderer?.gl, kur = mipAraci(game);
  if (!kur) return;
  let keys = null, sira = 0;
  // Çizim bittikten sonra, üç karede bir doku: ekran kartı kuyruğu birikip ana iş parçacığını bekletmez
  const step = () => {
    if (sira++ % 3 || gl.isContextLost()) return;
    if (!keys) {
      keys = game.textures.getTextureKeys().filter((k) => MIP_KEYS.test(k));
      // Takım rengi shader'dan geldiği için _red kopyaları hiç çizilmez: ekran kartı belleğini boşalt (~120 MB)
      for (const k of game.textures.getTextureKeys()) if (/^(u_|tower_|c_|b_).*_?red(_|$)/.test(k)) { const g = game.textures.get(k).source[0]?.glTexture; if (g?.webGLTexture) { gl.bindTexture(gl.TEXTURE_2D, g.webGLTexture); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); } }
      keys = keys.filter((k) => !/_red(_|$)/.test(k) && !game.textures.get(k).source[0]?.glTexture?.mipW);
    }
    const k = keys.shift();
    if (k === undefined) { game.events.off('postrender', step); return; }
    const src = game.textures.get(k)?.source[0], wrap = src?.glTexture;
    if (wrap && !wrap.mipW) kur(wrap, src.width, src.height);
  };
  game.events.on('postrender', step);
}

/** Dokuyu ilk hâline döndürür (kar eridi): bitmap çözülmüş hazır gelir, ekran kartına yeniden yüklenir */
export function dokuyuTazele(game, ad, bitmap) {
  const gl = game.renderer?.gl, src = game.textures.get(ad)?.source[0], wrap = src?.glTexture, kur = mipAraci(game);
  if (!kur || !wrap?.webGLTexture) return;
  const tex = gl.createTexture();
  game.renderer.pipelines.clear();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);      // bitmap zaten çarpılmış
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  for (const [a, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, v);
  gl.deleteTexture(wrap.webGLTexture);
  wrap.webGLTexture = tex;
  kur(wrap, src.width, src.height);
}

export const UNIT_LABELS = { soldier: 'Kılıçlı', archer: 'Okçu', knight: 'Atlı', paladin: 'Şövalye', wolf: 'Kurt', wolf_alpha: 'Alfa Kurt', commander: 'Baş Komutan' };
// Kahraman birlikleri (server/heroes/): haritada daha iri gölge/halka ve altın taç nişanı
export const HERO_KINDS = new Set(['commander']);
export const isHeroKind = (k) => HERO_KINDS.has(k);
export const ROMAN_SQUAD = ['', 'I', 'II', 'III'];

// Seçim kutusu HUD için fırçalanmış altın/fildişi (#ebd5a7) 1.75px inline SVG mikro ikonlar (sıfır sistem emojisi!)
export const BOX_SVG = {
  box: '<svg class="sb-svg" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M3 6.5V3h3.5M11.5 3H15v3.5M15 11.5V15h-3.5M6.5 15H3v-3.5"/></svg>',
  sword: '<svg class="sb-svg" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 3.5L7 11M11.8 3.5h2.7v2.7M5.2 9.2l3.6 3.6M3.5 14.5l3-3"/></svg>',
  shield: '<svg class="sb-svg" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"><path d="M9 2.5l5.2 2v4.3c0 3.4-2.2 5.7-5.2 6.9-3-1.2-5.2-3.5-5.2-6.9V4.5L9 2.5z"/></svg>',
  crown: '<svg class="sb-svg" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"><path d="M3 13.5h12L16 6l-3.6 2.8L9 4.2 5.6 8.8 2 6l1 7.5z"/></svg>',
  bow: '<svg class="sb-svg" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M5.5 3.2c4.8 1.6 6.7 5.2 5.2 11.6M5.5 3.2L11 14.8M3.2 9h11.3M12.2 6.8L14.6 9l-2.4 2.2"/></svg>',
  horse: '<svg class="sb-svg" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 14.5v-4.2l3.2-4.8 3.3-2 3 2.5-1.8 2.6-2.7-.4-1.5 2.4h4.5v3.9"/></svg>',
  recycle: '<svg class="sb-svg" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M6.2 4.2L9 2.5l2.8 1.7M14.2 8.2l1.3 3-2.3 2.3M3.8 8.2l-1.3 3 2.3 2.3M5.8 14.2h6.4"/></svg>',
};

export function dirToFace(dx, dy) {
  if (Math.hypot(dx, dy) < 0.01) return { face: 'front', flip: false };
  const ang = Math.atan2(dy, dx);
  const pi = Math.PI;
  if (Math.abs(ang - pi / 2) < pi / 8) return { face: 'down', flip: false };
  if (Math.abs(ang + pi / 2) < pi / 8) return { face: 'up', flip: false };
  if (Math.abs(ang) < pi / 8) return { face: 'side', flip: true };
  if (Math.abs(ang) > (7 * pi) / 8) return { face: 'side', flip: false };
  if (ang > 0) return { face: 'front', flip: dx >= 0 };
  return { face: 'back', flip: dx >= 0 };
}

export const ARMS = { px: [1, 0, 0.3], nx: [-1, 0, -0.3], py: [0, 1, 0.3], ny: [0, -1, -0.3] };
export const TIER_KIND = [null, 'wood', 'stone', 'archer', 'fire', 'double', 'catapult'];
export const CAMP_KIND = { 11: 'knight', 12: 'archer', 13: 'mine', 14: 'cook', 15: 'scout', 16: 'lumber', 17: 'outpost' };
export const isCamp = (c) => c >= 11 && c <= 17;
export const campCells = (x, y) => [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]];
export const ckey = (x, y) => `${x},${y}`;
// Karakolu yıkılmış (tarafsız) bölgede kalan yapıları boyamak için sahte sahip kimliği
export const NEUTRAL_OWNER = '__neutral__';

/** 4-bağlantılı Bresenham ızgara çizgisi (çapraz boşluk bırakmaz) */
export function gridLine4(a, b) {
  const out = [];
  let x0 = a.x, y0 = a.y;
  const x1 = b.x, y1 = b.y;
  out.push([x0, y0]);
  if (x0 === x1 && y0 === y1) return out;
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let guard = 0;
  while ((x0 !== x1 || y0 !== y1) && guard++ < 200) {
    const e2 = err * 2;
    const stepX = e2 > -dy;
    const stepY = e2 < dx;
    if (stepX && stepY) {
      // Çapraz adımda 4-bağlantılı köprü hücresi ekle (önce büyük eksen)
      if (dx >= dy) { x0 += sx; err -= dy; out.push([x0, y0]); y0 += sy; err += dx; out.push([x0, y0]); }
      else { y0 += sy; err += dx; out.push([x0, y0]); x0 += sx; err -= dy; out.push([x0, y0]); }
    } else if (stepX) {
      x0 += sx; err -= dy; out.push([x0, y0]);
    } else if (stepY) {
      y0 += sy; err += dx; out.push([x0, y0]);
    }
  }
  return out;
}

/** Tek geçişli L-köşe budaması: 4-bağlantılı duvarda oluşan gereksiz 2×2 merdiven topaklarını temizler */
export function pruneWallLumps(cells) {
  if (!cells || cells.length <= 2) return cells ? cells.slice() : [];
  // Önce ardışık tekrarları kaldır
  const dedup = [];
  const seen = new Set();
  for (const [x, y] of cells) {
    const k = `${x},${y}`;
    if (seen.has(k)) continue;
    seen.add(k);
    dedup.push([x, y]);
  }
  if (dedup.length <= 2) return dedup;
  const out = [dedup[0]];
  for (let i = 1; i < dedup.length - 1; i++) {
    const prev = out[out.length - 1];
    const next = dedup[i + 1];
    // prev ile next zaten 4-komşuysa (|dx|+|dy| === 1), aradaki dedup[i] gereksiz 2×2 şişkinliğidir -> buda!
    if (Math.abs(prev[0] - next[0]) + Math.abs(prev[1] - next[1]) === 1) continue;
    out.push(dedup[i]);
  }
  out.push(dedup[dedup.length - 1]);
  return out;
}

/** Kule sürüklemesinde (tier 3..6) Voronoi köşelerine öncelikli + 3 hücre aralıklı burç seçimi */
export function selectTowerBastions(cells, cornerKeys = null, spacing = 3) {
  if (!cells || cells.length <= 1) return cells ? cells.slice() : [];
  const pickedIdx = new Set([0]);
  // 1) Öncelik: Voronoi sınır köşelerine en yakın burç hücreleri (en az 2 adım aralıklı)
  if (cornerKeys && cornerKeys.size > 0) {
    let lastCorner = 0;
    for (let i = 1; i < cells.length; i++) {
      if (cornerKeys.has(`${cells[i][0]},${cells[i][1]}`) && i - lastCorner >= 2) {
        pickedIdx.add(i);
        lastCorner = i;
      }
    }
  }
  // 2) Kalan boşlukları 3 hücre aralıkla simetrik doldur
  const anchors = [...pickedIdx].sort((a, b) => a - b);
  if (anchors[anchors.length - 1] !== cells.length - 1 && (cells.length - 1 - anchors[anchors.length - 1]) >= 2) {
    anchors.push(cells.length - 1);
    pickedIdx.add(cells.length - 1);
  }
  for (let a = 0; a < anchors.length - 1; a++) {
    const s = anchors[a], e = anchors[a + 1];
    const span = e - s;
    if (span >= spacing + 2) {
      const count = Math.max(1, Math.round(span / spacing) - 1);
      for (let k = 1; k <= count; k++) {
        pickedIdx.add(Math.round(s + (span * k) / (count + 1)));
      }
    }
  }
  return [...pickedIdx].sort((a, b) => a - b).map((i) => cells[i]);
}

export function hexToInt(hex) {
  return parseInt(String(hex || '#3b82f6').replace('#', ''), 16) || 0x3b82f6;
}

export function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    const intersect = (yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function cellCost(code) {
  if (code === 19) {
    const tc = store.config?.trapCost || { gold: 15, food: 0, wood: 20 };
    return { gold: tc.gold || 0, food: tc.food || 0, wood: tc.wood || 0 };
  }
  if (code === 18) {
    const bc = store.config?.bannerCost || { gold: 40, food: 0, wood: 30 };
    return { gold: bc.gold || 40, food: bc.food || 0, wood: bc.wood || 30 };
  }
  if (code === 17) {
    const me = store.players?.[store.myPlayerId];
    const k = typeof me?.outpostCount === 'number'
      ? me.outpostCount
      : (store.structures || []).filter((s) => s.ownerId === store.myPlayerId && s.code === 17 && s.hp > 0).length;
    return { gold: 0, food: Math.min(165, 45 + 20 * k), wood: Math.min(130, 40 + 15 * k) };
  }
  if (code >= 11) {
    const c = store.config?.camps?.[code];
    return c ? { gold: c.gold || 0, food: c.food || 0, wood: c.wood || 0 } : { gold: 35, food: 0, wood: 35 };
  }
  const t = store.config?.tiers?.[code];
  return t ? { gold: t.gold || 0, food: 0, wood: t.wood || 0, reqCastle: t.reqCastle || 1 } : { gold: 6, food: 0, wood: 10, reqCastle: 1 };
}
