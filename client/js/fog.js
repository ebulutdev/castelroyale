// Kule İttifakı — NORTHGARD STİLİ 3D BULUTUMSU WEBGL SAVAŞ SİSİ
//
// RTX 5070 Ti Cycles 4D izotropik 1024×1024 hacimsel bulut dokusu (fog_noise.webp) + özel WebGL shader:
//   - Kapalı bölgeler nehir kıyısına ve köprülerin kuzey yarısına kadar organik bulut kümeleriyle iner.
//   - Hiçbir kenar düz çizgi olmaz: büyük kademeli bulut lobları + çift katmanlı paralaks duman akışı.
//   - İç bölge düz siyah boya değildir: derin gece-siyahı vadilerden yükselen, ay ışığı almış koyu
//     lacivert/arduvaz 3D kabarık fırtına bulutu kubbeleri sürekli nefes alarak süzülür; düşman yapıları
//     tam opak örtü altında tamamen gizli kalır.
//   - Açık arazi sınırında geniş, tüysü, soğuk mavi-gümüş Northgard sis bulutları çimen/nehir üstüne taşar.
import { TW2, TH2 } from './iso.js';
import { IS_MOBILE } from './store.js';

const COLS = [[-24, -8], [-8, 8], [8, 24]];
const ROWS = [[-19.5, -6.5], [-6.5, 6], [6, 20.5], [20.5, 34.75]];
export const TOWER_PATCH = 7;
export const FOG_DEPTH = 4300;
const RIVER_V = 34.75;

// Sürekli bulut alanının dünya sınırları (kurucuda gerçek TW2/TH2 ile hesaplanır)
const TEX_SIZE = 256;

const FOG_FRAG = `
precision mediump float;
uniform sampler2D uMainSampler;
uniform sampler2D uNoiseTex;
uniform float uTime;
varying vec2 outTexCoord;

void main() {
  vec4 field = texture2D(uMainSampler, outTexCoord);
  float raw = field.r;
  float torch = field.g;
  if (raw < 0.003) {
    gl_FragColor = vec4(0.0);
    return;
  }

  // İzotropik dünya UV (2688 x 2410 ≈ 1.12 : 1) — fract() YOK!
  // gl.REPEAT donanımsal sarma sayesinde doku sınırlarında tek bir düz çizgi/dikiş bile oluşmaz.
  vec2 wuv = outTexCoord * vec2(1.12, 1.0);
  float t = uTime;

  // 2 yumuşak paralaks katmanlı Cycles 3D kabarık kümülüs bulutu:
  //   Katman 1 (alt): yavaş süzülen iri, pamuksu 3D bulut kubbeleri
  //   Katman 2 (üst): hafifçe kayan orta ölçekli puf bulut tepeleri + ipeksi tül
  vec2 uv1 = wuv * 1.08 + vec2(t * 0.008, -t * 0.003);
  vec4 s1 = texture2D(uNoiseTex, uv1);
  vec2 warp = vec2(s1.r - 0.5, s1.g - 0.5) * 0.055;
  vec2 uv2 = wuv * 1.72 + vec2(-t * 0.011, t * 0.005) + warp;
  vec4 s2 = texture2D(uNoiseTex, uv2);
  ${IS_MOBILE ? 'float wisp = s2.b;' : 'vec2 uv3 = wuv * 2.45 + vec2(t * 0.015, t * 0.004);\n  float wisp = texture2D(uNoiseTex, uv3).b;'}

  // Kabarık, yuvarlak 3D bulut yastığı yüksekliği (buruşuk kâğıt/sert kabartma YOK!)
  float dome = s1.r * 0.62 + s2.g * 0.30 + wisp * 0.08;
  // Üst katman bulut tepesi alt katmanın üstünde kabarık derinlik kazanır
  float upperPuff = smoothstep(0.18, 0.88, s1.r * 0.58 + s2.g * 0.42);
  float crownHighlight = smoothstep(0.46, 0.94, s1.r * 0.68 + s2.g * 0.32) * (0.72 + 0.28 * wisp);

  // Geniş, ipeksi, dalgalı bulut sınırı (keskin hat / düz çizgi YOK!)
  float rimBand = smoothstep(0.01, 0.44, raw) * smoothstep(1.0, 0.48, raw);
  float f = clamp(raw + (dome - 0.46) * 0.52 * rimBand, 0.0, 1.0);

  // Ultra yumuşak kademeli Northgard geçişi:
  //   mistA: nehir ve çimen üstüne tüysü, şeffaf akşam sisiyle erir
  //   bodyA: dış sisten kabarık, dolgun kuzey fırtına bulutu denizine ipeksi geçiş
  float mistA = smoothstep(0.02, 0.58, f);
  float bodyA = smoothstep(0.22, 0.84, f);
  float deepIn = smoothstep(0.58, 0.96, raw);

  // Dış sınır sisi: zarif, dingin kuzey akşam buğusu (çimenle sert kontrast yapmaz)
  float mt = smoothstep(0.12, 0.88, dome);
  vec3 mistLo = vec3(0.26, 0.38, 0.49);
  vec3 mistHi = vec3(0.68, 0.79, 0.87);
  vec3 mistCol = mix(mistLo, mistHi, mt);

  // İç bulut denizi: şık, derin ve kadifemsi kuzey alacakaranlık tonları
  //   Vadiler: derin fiyort laciverti (#091320 — sert kapkara mürekkep çatlağı değil!)
  //   Gövde: yumuşak kuzey arduvaz-indigosu (#1b2f44)
  //   Kabarık 3D tepeler: ay ışıklı pudra gümüş-mavi (#385571 -> #52738f)
  vec3 troughCol = mix(vec3(0.048, 0.084, 0.132), vec3(0.028, 0.052, 0.088), deepIn);
  vec3 bodyCol   = vec3(0.112, 0.184, 0.268);
  vec3 puffCol   = vec3(0.228, 0.336, 0.444);
  vec3 crestCol  = vec3(0.345, 0.472, 0.582);

  vec3 cloudCol = mix(troughCol, bodyCol, smoothstep(0.06, 0.52, upperPuff));
  cloudCol = mix(cloudCol, puffCol, smoothstep(0.38, 0.84, upperPuff) * 0.86);
  cloudCol = mix(cloudCol, crestCol, crownHighlight * 0.62);
  // Tepelerin üstünde çok hafif inci-gümüş atmosferik tül
  cloudCol += vec3(0.036, 0.054, 0.072) * wisp * upperPuff;

  // Gözcü meşale ışığı: sınır bulutlarını sıcak kehribar-altın ışıkla yumuşakça aydınlatır
  float glow = clamp(torch * 1.35, 0.0, 1.0) * smoothstep(0.03, 0.45, mistA) * (1.0 - bodyA * 0.62);
  mistCol = mix(mistCol, vec3(0.98, 0.80, 0.46), glow * 0.78);

  vec3 rgb = mix(mistCol, cloudCol, bodyA);
  // İçeride tam opak (düşman üssü %100 gizli), dışarıda ipeksi ve tüysü erime
  float alpha = clamp(mistA * (0.58 + 0.42 * dome) + bodyA * 0.995, 0.0, 0.996);

  // Phaser 3 WebGL premultiplied alpha çıkışı
  gl_FragColor = vec4(rgb * alpha, alpha);
}
`;

class NorthgardFogPipeline extends Phaser.Renderer.WebGL.Pipelines.SinglePipeline {
  constructor(game) {
    super({ game, fragShader: FOG_FRAG });
    this.noiseTex = null;
    this.fieldGlTex = null;
    this.noiseInit = false;
    this.fieldInit = false;
  }

  onBind() {
    this.set1f('uTime', this.game.loop.time * 0.001);
    const gl = this.gl;
    if (this.fieldGlTex && !this.fieldInit) {
      // TEXTURE1 üstünde ayarla ki Phaser'ın TEXTURE0 önbelleği hiç bozulmasın!
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.fieldGlTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      this.fieldInit = true;
    }
    if (this.noiseTex) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.noiseTex);
      if (!this.noiseInit) {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        this.noiseInit = true;
      }
      gl.activeTexture(gl.TEXTURE0);
      this.set1i('uNoiseTex', 1);
    }
  }
}

/** Bakış çerçevesindeki (x, y) noktasının parçası (yoksa -1); sunucudaki patchAt ile aynı. */
export function patchAt(x, y) {
  const u = x - y;
  const v = x + y;
  for (let r = 0; r < ROWS.length; r++) {
    if (v < ROWS[r][0] || v >= ROWS[r][1]) continue;
    for (let c = 0; c < COLS.length; c++) if (u >= COLS[c][0] && u < COLS[c][1]) return r * 3 + c;
  }
  return -1;
}

export function patchRects() {
  const out = [];
  for (const [v0, v1] of ROWS) for (const [u0, u1] of COLS) out.push({ u0, u1, v0, v1 });
  return out;
}

export class FogLayer {
  static preload(scene, manifest) {
    if (manifest.fogNoise?.file) scene.load.image('fog_noise', manifest.fogNoise.file);
    (manifest.clouds || []).forEach((c, i) => scene.load.image('cloud_' + i, c.file));
  }

  constructor(scene, manifest) {
    this.scene = scene;
    const list = manifest.clouds || [];
    this.wispKeys = list.map((_c, i) => i);
    this.keys = this.wispKeys;

    this.root = scene.add.container(0, 0).setDepth(FOG_DEPTH);
    this.borderL = scene.add.graphics();
    this.burstL = scene.add.container(0, 0);
    this.sealL = scene.add.container(0, 0);

    // setProj() sonrası gerçek TW2/TH2 ile dünya sınırlarını hesapla (nehir ötesine taşar, asla düz kesilmez!)
    this.field = {
      x0: -28 * TW2,
      x1: 28 * TW2,
      y0: -25.5 * TH2,
      y1: 45.5 * TH2,
    };
    this.field.w = this.field.x1 - this.field.x0;
    this.field.h = this.field.y1 - this.field.y0;

    this.initFieldCanvases();
    this.fogImg = scene.add.image(this.field.x0, this.field.y0, 'fog_field')
      .setOrigin(0, 0)
      .setDisplaySize(this.field.w, this.field.h);
    this.attachFogPipeline();

    this.root.add([this.borderL, this.fogImg, this.burstL, this.sealL]);

    this.peeks = new Map();
    this.patches = patchRects().map((r, i) => this.buildPatch(r, i));
    this.open = new Set();
    this.dirty = true;
    this.lastRebuild = 0;
    this.known = false;
    this.shown = false;
    this.root.setVisible(false);
    this.rebuildField();
    this.drawZoneBorders();
  }

  initFieldCanvases() {
    const T = this.scene.textures;
    if (T.exists('fog_field')) T.remove('fog_field');
    this.fieldTex = T.createCanvas('fog_field', TEX_SIZE, TEX_SIZE);
    this.fieldCtx = this.fieldTex.getContext();

    this.maskC = document.createElement('canvas');
    this.maskC.width = TEX_SIZE;
    this.maskC.height = TEX_SIZE;
    this.maskCtx = this.maskC.getContext('2d');

    this.blurC = document.createElement('canvas');
    this.blurC.width = TEX_SIZE;
    this.blurC.height = TEX_SIZE;
    this.blurCtx = this.blurC.getContext('2d');
  }

  attachFogPipeline() {
    const r = this.scene.renderer;
    this.useShader = false;
    if (!r || !r.pipelines || !this.scene.textures.exists('fog_noise')) return;
    if (!r.pipelines.has('NorthgardFog')) {
      r.pipelines.add('NorthgardFog', new NorthgardFogPipeline(this.scene.game));
    }
    const pipe = r.pipelines.get('NorthgardFog');
    const src = this.scene.textures.get('fog_noise').source[0];
    const raw = src?.glTexture?.webGLTexture || src?.glTexture;
    const fSrc = this.fieldTex?.source?.[0];
    const fRaw = fSrc?.glTexture?.webGLTexture || fSrc?.glTexture;
    if (raw && typeof WebGLTexture !== 'undefined' && raw instanceof WebGLTexture) {
      pipe.noiseTex = raw;
      pipe.fieldGlTex = (fRaw && fRaw instanceof WebGLTexture) ? fRaw : null;
      pipe.noiseInit = false;
      this.fogImg.setPipeline('NorthgardFog');
      this.useShader = true;
    }
  }

  buildPatch(r, i) {
    const x0 = r.u0 * TW2;
    const x1 = r.u1 * TW2;
    const y0 = r.v0 * TH2;
    const y1 = r.v1 * TH2;
    const row = Math.floor(i / 3);
    const col = i % 3;
    const p = {
      i, r, row, col, x0, x1, y0, y1,
      cx: (x0 + x1) / 2, cy: (y0 + y1) / 2,
      cov: 1.0,
      gone: false,
      seal: null,
    };
    if (i === TOWER_PATCH) {
      const seal = this.makeSeal();
      seal.setPosition(p.cx, p.cy - 18);
      this.sealL.add(seal);
      p.seal = seal;
    }
    return p;
  }

  /** Karanlık bulut denizinin derinliğinde parlayan kuzey kalesi mührü (Parça 7). */
  makeSeal() {
    const g = this.scene.add.graphics();
    const gold = 0xe6be68;
    const cold = 0x94bfd9;
    g.fillStyle(0x0c1928, 0.62).fillCircle(0, 0, 56);
    g.lineStyle(2, cold, 0.48).strokeCircle(0, 0, 62);
    g.lineStyle(2.8, gold, 0.85).strokeCircle(0, 0, 50);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const r1 = k % 2 === 0 ? 50 : 52;
      const r2 = k % 2 === 0 ? 63 : 58;
      g.lineStyle(k % 2 === 0 ? 2.4 : 1.5, gold, 0.68);
      g.lineBetween(Math.cos(a) * r1, Math.sin(a) * r1, Math.cos(a) * r2, Math.sin(a) * r2);
    }
    g.fillStyle(gold, 0.90);
    g.fillRect(-14, -12, 28, 34);
    for (const mx of [-14, -4, 6]) g.fillRect(mx, -21, 8, 9);
    g.fillRect(-1, -40, 2.5, 19);
    g.fillTriangle(1.5, -40, 17, -34, 1.5, -28);
    g.fillStyle(0x07101a, 0.94);
    g.fillRoundedRect(-5, 8, 10, 14, { tl: 5, tr: 5, bl: 0, br: 0 });
    g.setAlpha(0.42);
    return g;
  }

  toTex(x, y) {
    return [
      ((x - this.field.x0) / this.field.w) * TEX_SIZE,
      ((y - this.field.y0) / this.field.h) * TEX_SIZE,
    ];
  }

  /**
   * Sürekli bulutumsu sis maskesini yeniden çizer:
   * - Kıyı parçaları (9,10,11) doğrudan nehir ve köprülerin kuzey yarısına kadar iner (arada boş yeşil şerit kalmaz).
   * - Her açık sınırda büyük, dalgalı ve kademeli bulut lobları boyanır (cetvel gibi düz sınır çizgisi asla oluşmaz!).
   */
  rebuildField() {
    this.dirty = false;
    const m = this.maskCtx;
    const b = this.blurCtx;
    const f = this.fieldCtx;

    m.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
    m.globalCompositeOperation = 'source-over';

    for (const p of this.patches) {
      if (p.cov <= 0.005) continue;
      const riverEdge = p.r.v1 === RIVER_V;
      const closedW = p.col > 0 && this.patches[p.i - 1].cov > 0.35;
      const closedE = p.col < 2 && this.patches[p.i + 1].cov > 0.35;
      const closedN = p.row > 0 && this.patches[p.i - 3].cov > 0.35;
      const closedS = !riverEdge && this.patches[p.i + 3].cov > 0.35;

      // Kıyı parçaları tam kuzey kıyı çizgisine iner: arada çıplak düşman çimeni kalmaz,
      // mavi nehir suyu ve kemerli köprü gövdeleri yumuşak bulut sisinin altında netçe seçilir!
      const padL = p.col === 0 ? -180 : (closedW ? -18 : 22);
      const padR = p.col === 2 ? -180 : (closedE ? -18 : 22);
      const padT = p.row === 0 ? -220 : (closedN ? -18 : 22);
      const padB = riverEdge ? 104 : (closedS ? -18 : 22);

      const shrink = (1.0 - p.cov) * 90;
      const wx0 = p.x0 + padL + shrink;
      const wx1 = p.x1 - padR - shrink;
      const wy0 = p.y0 + padT + shrink * 0.85;
      const wy1 = p.y1 - padB - shrink * 0.85;
      if (wx1 <= wx0 || wy1 <= wy0) continue;

      const [tx0, ty0] = this.toTex(wx0, wy0);
      const [tx1, ty1] = this.toTex(wx1, wy1);
      const tw = tx1 - tx0;
      const th = ty1 - ty0;

      const rBig = Math.min(tw * 0.44, th * 0.44);
      const rMid = Math.min(tw * 0.24, th * 0.24);
      const rTL = (!closedN && !closedW) ? rBig : (!closedN || !closedW ? rMid : 0);
      const rTR = (!closedN && !closedE) ? rBig : (!closedN || !closedE ? rMid : 0);
      const rBR = (!closedS && !closedE) ? rBig : (!closedS || !closedE ? rMid : 0);
      const rBL = (!closedS && !closedW) ? rBig : (!closedS || !closedW ? rMid : 0);

      m.fillStyle = `rgba(255, 0, 0, ${Math.min(1, p.cov * 1.15).toFixed(3)})`;
      roundRectPath(m, tx0, ty0, tw, th, rTL, rTR, rBR, rBL);
      m.fill();

      // HER AÇIK SINIR BOYUNCA İRİ, YUVARLAK BULUT KÜMELERİ: düz çizgiyi tamamen pamuksu bulut siluetine çevirir!
      const rnd = mulberry(5100 + p.i * 97);
      const drawBillows = (ax, ay, bx, by, nx, ny, count, rMin, rMax) => {
        for (let k = 0; k < count; k++) {
          const frac = (k + 0.5) / count + (rnd() - 0.5) * 0.16;
          const wave = Math.sin(frac * Math.PI * 2.1 + p.i * 2.1 + k * 1.35) * 0.72 + (rnd() - 0.5) * 0.58;
          const rad = (rMin + rnd() * (rMax - rMin)) * (0.45 + 0.55 * p.cov);
          const cx = ax + (bx - ax) * frac + nx * wave * rad * 0.82;
          const cy = ay + (by - ay) * frac + ny * wave * rad * 0.82;
          m.beginPath();
          m.arc(cx, cy, rad, 0, Math.PI * 2);
          m.fill();
        }
      };

      // Güney açık kenarı (nehir boyunca yumuşak, yuvarlak bulut bukleleri — köprüleri boğmadan kuzey kıyısını sarar!)
      if (!closedS) drawBillows(tx0 + 6, ty1 - 3, tx1 - 6, ty1 - 3, 0, 1, 4, 8.0, 13.5);
      // Kuzey açık kenarı
      if (!closedN && p.row > 0) drawBillows(tx0 + 6, ty0 + 2, tx1 - 6, ty0 + 2, 0, -1, 4, 8.5, 14.5);
      // Batı açık kenarı
      if (!closedW && p.col > 0) drawBillows(tx0 + 2, ty0 + 6, tx0 + 2, ty1 - 6, -1, 0, 3, 8.5, 14.5);
      // Doğu açık kenarı
      if (!closedE && p.col < 2) drawBillows(tx1 - 2, ty0 + 6, tx1 - 2, ty1 - 6, 1, 0, 3, 8.5, 14.5);
    }

    // Gözcü tararken tam önündeki bulutu hafifçe aralar (köprü başı dahil)
    m.globalCompositeOperation = 'destination-out';
    for (const pk of this.peeks.values()) {
      const [sx, sy] = this.toTex(pk.lx, pk.ly);
      const rad = 16 + pk.prog * 14;
      const grd = m.createRadialGradient(sx, sy, 2, sx, sy, rad);
      grd.addColorStop(0, `rgba(0,0,0,${(0.55 + pk.prog * 0.35).toFixed(3)})`);
      grd.addColorStop(0.55, `rgba(0,0,0,${(0.26 * pk.prog).toFixed(3)})`);
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      m.fillStyle = grd;
      m.beginPath();
      m.arc(sx, sy, rad, 0, Math.PI * 2);
      m.fill();
    }

    // Saf JS 3 geçişli Gauss bulanıklaştırma (iOS Safari / Expo Go WKWebView ctx.filter'ı desteklemez!)
    // Tüm telefon ve masaüstünde %100 aynı geniş, ipeksi, pamuksu bulut geçişini <1 ms içinde üretir.
    const rawMask = m.getImageData(0, 0, TEX_SIZE, TEX_SIZE).data;
    const blurred = gaussianBlurRed(rawMask, TEX_SIZE, TEX_SIZE, 12);

    if (this.useShader) {
      const outImg = this.fieldImgData || (this.fieldImgData = f.createImageData(TEX_SIZE, TEX_SIZE));
      const od = outImg.data;
      const zeroFrom = (TEX_SIZE - 10) * TEX_SIZE;
      for (let i = 0; i < TEX_SIZE * TEX_SIZE; i++) {
        const k = i * 4;
        // Alt 10 piksel satırını sıfırla (CLAMP_TO_EDGE ile çim üstünde 1px çizgi asla oluşamaz!)
        od[k] = i >= zeroFrom ? 0 : Math.min(255, Math.round(blurred[i]));
        od[k + 1] = 0;
        od[k + 2] = 0;
        od[k + 3] = 255;
      }
      f.putImageData(outImg, 0, 0);
      if (this.peeks.size) {
        f.globalCompositeOperation = 'lighter';
        for (const pk of this.peeks.values()) {
          const [sx, sy] = this.toTex(pk.lx, pk.ly - 10);
          const rad = 20 + pk.prog * 18;
          const grd = f.createRadialGradient(sx, sy, 1, sx, sy, rad);
          grd.addColorStop(0, `rgba(0, 255, 0, ${(0.38 + pk.prog * 0.62).toFixed(3)})`);
          grd.addColorStop(0.55, `rgba(0, 255, 0, ${(0.20 + pk.prog * 0.30).toFixed(3)})`);
          grd.addColorStop(1, 'rgba(0, 255, 0, 0)');
          f.fillStyle = grd;
          f.beginPath();
          f.arc(sx, sy, rad, 0, Math.PI * 2);
          f.fill();
        }
        f.globalCompositeOperation = 'source-over';
      }
    } else {
      const out = f.createImageData(TEX_SIZE, TEX_SIZE);
      const zeroFrom = (TEX_SIZE - 10) * TEX_SIZE;
      for (let i = 0; i < TEX_SIZE * TEX_SIZE; i++) {
        const v = i >= zeroFrom ? 0 : blurred[i] / 255;
        if (v < 0.02) continue;
        const k = i * 4;
        const mistA = smoothstep(0.05, 0.45, v);
        const darkM = smoothstep(0.34, 0.78, v);
        out.data[k] = Math.round(115 * (1 - darkM) + 12 * darkM);
        out.data[k + 1] = Math.round(152 * (1 - darkM) + 22 * darkM);
        out.data[k + 2] = Math.round(184 * (1 - darkM) + 36 * darkM);
        out.data[k + 3] = Math.round(Math.min(1, mistA * 0.85 + darkM) * 255);
      }
      f.putImageData(out, 0, 0);
    }
    this.fieldTex.refresh();
    if (this.useShader) {
      const pipe = this.scene.renderer?.pipelines?.get('NorthgardFog');
      const fSrc = this.fieldTex?.source?.[0];
      const fRaw = fSrc?.glTexture?.webGLTexture || fSrc?.glTexture;
      if (pipe && fRaw) {
        pipe.fieldGlTex = fRaw;
        pipe.fieldInit = false;
      }
    }
  }

  /** Organik kıvrımlı Northgard bölge sınır çizgileri (dış mavi sisten zarifçe sızar, bulut içinde kaybolur). */
  drawZoneBorders() {
    const g = this.borderL;
    g.clear();

    const curvedDash = (x1, y1, x2, y2, seed, color, alpha, width = 2.4) => {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      if (len < 24) return;
      const nx = -dy / len;
      const ny = dx / len;
      const steps = Math.max(12, Math.round(len / 18));
      const amp = Math.min(22, len * 0.045);
      const phase = seed * 2.17;
      g.lineStyle(width, color, alpha);
      for (let s = 0; s < steps; s += 2) {
        const t0 = (s + 0.2) / steps;
        const t1 = Math.min(1, (s + 1.15) / steps);
        const pt = (t) => {
          const env = Math.sin(t * Math.PI);
          const w = Math.sin(t * Math.PI * 2 + phase) * amp * env;
          return [x1 + dx * t + nx * w, y1 + dy * t + ny * w];
        };
        const [ax, ay] = pt(t0);
        const [bx, by] = pt(t1);
        g.lineBetween(ax, ay, bx, by);
      }
    };

    const activeTargets = new Set([...this.peeks.values()].map((pk) => pk.patch));

    for (const p of this.patches) {
      const pOpen = this.open.has(p.i);
      if (p.col < 2) {
        const nb = p.i + 1;
        const nbOpen = this.open.has(nb);
        if (pOpen || nbOpen) {
          const isFrontier = pOpen !== nbOpen;
          const hot = isFrontier && (activeTargets.has(p.i) || activeTargets.has(nb));
          const col = hot ? 0xffcf66 : isFrontier ? 0xd8ebf7 : 0xbdd2e0;
          const alp = hot ? 0.78 : isFrontier ? 0.42 : 0.20;
          const yEnd = p.r.v1 === RIVER_V ? p.y1 - 44 : p.y1;
          curvedDash(p.x1, p.y0 + 14, p.x1, yEnd - 14, p.i * 3 + 1, col, alp, hot ? 3.2 : 2.3);
        }
      }
      if (p.row < 3) {
        const nb = p.i + 3;
        const nbOpen = this.open.has(nb);
        if (pOpen || nbOpen) {
          const isFrontier = pOpen !== nbOpen;
          const hot = isFrontier && (activeTargets.has(p.i) || activeTargets.has(nb));
          const col = hot ? 0xffcf66 : isFrontier ? 0xd8ebf7 : 0xbdd2e0;
          const alp = hot ? 0.78 : isFrontier ? 0.42 : 0.20;
          curvedDash(p.x0 + 16, p.y1, p.x1 - 16, p.y1, p.i * 5 + 2, col, alp, hot ? 3.2 : 2.3);
        }
      }
    }
  }

  /** Bölge açıldığında etrafa savrulup eriyen hacimsel mavi-gri bulut tülleri. */
  spawnRevealSmoke(p) {
    if (!this.wispKeys.length) return;
    const S = this.scene;
    const rnd = mulberry(9100 + p.i * 37);
    for (let k = 0; k < 5; k++) {
      const key = this.wispKeys[Math.floor(rnd() * this.wispKeys.length)];
      const ang = (k / 5) * Math.PI * 2 + rnd() * 0.6;
      const sx = p.cx + Math.cos(ang) * 75;
      const sy = p.cy + Math.sin(ang) * 50;
      const sc = 0.90 + rnd() * 0.48;
      const c = S.add.image(sx, sy, 'cloud_' + key)
        .setScale(sc * 0.85, sc * 0.75)
        .setFlipX(rnd() < 0.5)
        .setTint(0x9bc0d9)
        .setAlpha(0.58);
      this.burstL.add(c);
      S.tweens.add({
        targets: c,
        x: sx + Math.cos(ang) * 195,
        y: sy + Math.sin(ang) * 130 - 32,
        scaleX: sc * 1.48,
        scaleY: sc * 1.18,
        alpha: 0,
        duration: 1080 + rnd() * 320,
        ease: 'Cubic.easeOut',
        onComplete: () => c.destroy(),
      });
    }
  }

  place(off) {
    if (this.root.x !== off.x || this.root.y !== off.y) this.root.setPosition(off.x, off.y);
  }

  setScoutPeek(id, patchIdx, prog, worldX, worldY) {
    const prev = this.peeks.get(id);
    const changedPatch = (prev?.patch ?? -1) !== patchIdx;
    if (patchIdx < 0 || prog <= 0) {
      if (this.peeks.delete(id)) {
        this.dirty = true;
        if (changedPatch) this.drawZoneBorders();
      }
      return;
    }
    const lx = worldX - this.root.x;
    const ly = worldY - this.root.y;
    const moved = !prev || Math.abs(prev.prog - prog) > 0.015 || Math.hypot(prev.lx - lx, prev.ly - ly) > 4;
    this.peeks.set(id, { patch: patchIdx, prog, lx, ly });
    if (moved) this.dirty = true;
    if (changedPatch) this.drawZoneBorders();
  }

  sync(list) {
    const want = new Set(list || []);
    if ([...this.open].some((i) => !want.has(i))) {
      this.open.clear();
      this.peeks.clear();
      for (const p of this.patches) this.cover(p);
      this.dirty = true;
      this.drawZoneBorders();
      if (this.shown) this.rollIn();
    }
    const fresh = [];
    for (const i of want) {
      if (this.open.has(i)) continue;
      this.open.add(i);
      fresh.push(i);
      this.reveal(this.patches[i], this.known && this.shown);
    }
    if (fresh.length) {
      this.dirty = true;
      this.drawZoneBorders();
    }
    this.known = true;
    return fresh;
  }

  cover(p) {
    this.scene.tweens.killTweensOf(p);
    p.gone = false;
    p.cov = 1.0;
    if (p.seal) {
      this.scene.tweens.killTweensOf(p.seal);
      p.seal.setVisible(true).setScale(1).setAlpha(0.42);
    }
  }

  reveal(p, animate) {
    p.gone = true;
    this.scene.tweens.killTweensOf(p);
    if (!animate) {
      p.cov = 0;
      if (p.seal) p.seal.setVisible(false);
      this.dirty = true;
      return;
    }
    this.spawnRevealSmoke(p);
    this.scene.tweens.add({
      targets: p,
      cov: 0,
      duration: 1150,
      ease: 'Sine.easeInOut',
      onUpdate: () => { this.dirty = true; },
      onComplete: () => { this.dirty = true; },
    });
    if (p.seal) {
      this.scene.tweens.killTweensOf(p.seal);
      this.scene.tweens.add({
        targets: p.seal,
        scaleX: 1.85,
        scaleY: 1.85,
        alpha: 0,
        duration: 720,
        ease: 'Cubic.easeOut',
        onComplete: () => p.seal.setVisible(false),
      });
    }
  }

  rollIn() {
    this.shown = true;
    this.root.setVisible(true);
    for (const p of this.patches) {
      if (p.gone) continue;
      this.scene.tweens.killTweensOf(p);
      p.cov = 0;
      const delay = (3 - p.row) * 200 + Math.abs(p.col - 1) * 90;
      this.scene.tweens.add({
        targets: p,
        cov: 1,
        delay,
        duration: 850,
        ease: 'Cubic.easeOut',
        onUpdate: () => { this.dirty = true; },
        onComplete: () => { this.dirty = true; },
      });
      if (p.seal) {
        p.seal.setVisible(true).setAlpha(0).setScale(0.85);
        this.scene.tweens.add({ targets: p.seal, alpha: 0.42, scaleX: 1, scaleY: 1, delay: 900, duration: 680 });
      }
    }
    this.dirty = true;
    this.drawZoneBorders();
  }

  showNow() {
    if (this.shown) return;
    this.shown = true;
    this.root.setVisible(true);
    this.dirty = true;
    this.rebuildField();
  }

  hide() {
    this.root.setVisible(false);
  }

  update(time) {
    if (!this.root.visible) return;
    // Mobil CPU optimizasyonu: sis maskesi en fazla ~22 Hz (45 ms) yenilenir; WebGL shader 60 FPS akmaya devam eder!
    if (this.dirty && time - this.lastRebuild >= 45) {
      this.lastRebuild = time;
      this.rebuildField();
    }
    const tp = this.patches[TOWER_PATCH];
    if (tp && !tp.gone && tp.seal && tp.seal.visible && !this.scene.tweens.isTweening(tp.seal)) {
      const b = Math.sin(time * 0.0020);
      tp.seal.setScale(1 + b * 0.045).setAlpha(0.40 + b * 0.08);
    }
  }
}

function gaussianBlurRed(rgba, w, h, radius) {
  const a = new Float32Array(w * h);
  const b = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) a[i] = rgba[i * 4];
  const inv = 1 / (2 * radius + 1);
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let sum = a[row] * (radius + 1);
      for (let k = 1; k <= radius; k++) sum += a[row + Math.min(w - 1, k)];
      for (let x = 0; x < w; x++) {
        b[row + x] = sum * inv;
        sum += a[row + Math.min(w - 1, x + radius + 1)] - a[row + Math.max(0, x - radius)];
      }
    }
    for (let x = 0; x < w; x++) {
      let sum = b[x] * (radius + 1);
      for (let k = 1; k <= radius; k++) sum += b[Math.min(h - 1, k) * w + x];
      for (let y = 0; y < h; y++) {
        a[y * w + x] = sum * inv;
        sum += b[Math.min(h - 1, y + radius + 1) * w + x] - b[Math.max(0, y - radius) * w + x];
      }
    }
  }
  return a;
}

function roundRectPath(ctx, x, y, w, h, rTL, rTR, rBR, rBL) {
  ctx.beginPath();
  ctx.moveTo(x + rTL, y);
  ctx.lineTo(x + w - rTR, y);
  if (rTR > 0) ctx.quadraticCurveTo(x + w, y, x + w, y + rTR);
  ctx.lineTo(x + w, y + h - rBR);
  if (rBR > 0) ctx.quadraticCurveTo(x + w, y + h, x + w - rBR, y + h);
  ctx.lineTo(x + rBL, y + h);
  if (rBL > 0) ctx.quadraticCurveTo(x, y + h, x, y + h - rBL);
  ctx.lineTo(x, y + rTL);
  if (rTL > 0) ctx.quadraticCurveTo(x, y, x + rTL, y);
  ctx.closePath();
}

function smoothstep(e0, e1, x) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function mulberry(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
