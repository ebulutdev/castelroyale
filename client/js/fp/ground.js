// Komutan gözü — arazi: yükseklik, engel haritası, zemin ağı ve gölgelendiricisi. ctx.ground'u kurar.
//
//  * Ağ: tek örnekli çizim. Yakında 0,35 m'lik ızgara, uzakta dört ağaçla seyrekleşir; köşeler bir kaba kademeye
//    kayarak geçtiği için ne dikiş ne de sıçrama olur (CDLOD).
//  * Renk: haritanın mevsim dokusu (2B haritayla aynı renk). Göz hizasındaki ayrıntı ground_detail.webp'in altı
//    katmanından gelir (çim, toprak, kaya, kar, yaprak, çakıl; üretici: art/fp/make_ground.py) ve yalnız ORAN taşır.
//    Düşük kademede (FP_LITE) katmanların rengi aynı ağırlıkla karışır, ama ayrıntı yalnız baskın katmandan tek örnekle okunur.
//  * Sınır: yerde iki yanı sahibinin renginde çizgi, üstünde seyrek kazıklar (yandan bakışta çizgi incelir, flama okunur).
//  * Engel: sunucunun NavGrid ızgarası aynen kurulur (server/navgrid.js), üstüne gerçek su kıyısı eklenir;
//    işaretli uzaklık alanına çevrilir ki motion.js kare hücrelere takılmadan kaysın. Hesap: ground_data.js, ayrı iş parçacığında.
import * as THREE from '../../vendor/three.module.js';
import { store } from '../store.js';
import { fp, MODE } from './state.js';
import { LX, LY, grid2x, grid2z, lx2x, ly2z } from './coords.js';
import { loadPack, loadBitmap } from './pack.js';
import { hypot, clamp, damp } from './mathpool.js';
import { compute, nextFrame, turn } from './jobs.js';
import { atmo, DAMLA } from './sky.js';
import { PATCH, LEVELS, ZT, EDGE_MAX, DECK, zoneIndex, onDeck } from './ground_data.js';
import { imar, YESER, MEVSIM_YESIL } from '../scene/canli.js';

const DIR = new URL('../../assets/fp/', import.meta.url).href;
const ICE_Y = -0.82;
const MAX_NODES = 700;
const lite = (tier) => ({ FP_LITE: tier === 'eco' ? 1 : false });
const LOD0 = { high: 36, balanced: 26, eco: 19 };     // en ince ızgaranın yarıçapı (m); PATCH köşegeninin 2,3 katından küçük olamaz
const FADE_SEC = 9;                                   // mevsim geçişi

// ------------------------------------------------------------------ gölgelendirici

const VERT_HEAD = /* glsl */`
uniform sampler2D uHeight; uniform vec4 uGrid; uniform vec2 uStep; uniform vec3 uEye; uniform float uLod0;
attribute vec4 aNode;                      // ızgara köşesi (x, z), adım (hücre), üst kademe gibi
varying vec3 vW; varying vec2 vGeo;
float gH(vec2 g) { return texelFetch(uHeight, ivec2(g + 0.5), 0).r; }
vec3 gP(vec2 g) { return vec3(uGrid.x + g.x * uStep.x, gH(g), uGrid.y + g.y * uStep.y); }
vec3 terrain() {
  // aNode.w = 1: bu düğüm bir üst kademenin ağıymış gibi davranır (köşeler çifter çifter üst üste biner)
  vec2 lim = uGrid.zw, i = floor(position.xz / (1.0 + aNode.w));
  float s = aNode.z * (1.0 + aNode.w);
  vec2 g = min(aNode.xy + i * s, lim), c = min(aNode.xy + (i - mod(i, 2.0)) * s, lim);
  vec3 p = gP(g);
  float k = clamp((distance(p, uEye) / (uLod0 * s) - 0.74) / 0.22, 0.0, 1.0);
  p = mix(p, gP(c), k);
  vGeo = (mix(g, c, k) + 0.5) / (lim + 1.0);
  return p;
}`;

const FRAG_HEAD = /* glsl */`
precision highp sampler2DArray;
uniform sampler2D uGeo, uMapA, uMapB, uEdge, uZone, uOwner, uWear; uniform sampler2DArray uDet;
uniform sampler2D uTracks; uniform vec2 uFoot;
uniform vec4 uMap, uZoneMap; uniform float uFade, uRain, uGlow, uTime, uYagis, uYesil;
${YESER}
varying vec3 vW; varying vec2 vGeo;
${DAMLA}
vec3 gN, gBase; float gRough, gAo, gSu; vec3 gGlow, gCol;
float gTile;                               // tekrar kırıcı seçim (0..8)
vec4 det(float l, vec2 uv, vec2 dx, vec2 dy) {
  float i = floor(gTile), f = smoothstep(0.35, 0.65, gTile - i);
  vec2 oa = fract(vec2(i, i + 0.5) * vec2(0.754877, 0.569840)), ob = fract(vec2(i + 1.0, i + 1.5) * vec2(0.754877, 0.569840));
  vec4 a = vec4(0.0), b = vec4(0.0);
  if (f < 0.99) a = textureGrad(uDet, vec3(uv + oa, l), dx, dy);
  if (f > 0.01) b = textureGrad(uDet, vec3(uv + ob, l), dx, dy);
  float k = clamp(f + (b.r - a.r) * 1.6 * f * (1.0 - f) * 4.0, 0.0, 1.0);        // yüksek olan öne çıkar
  return mix(a, b, f < 0.01 ? 0.0 : f > 0.99 ? 1.0 : k);
}
float ratio(float t) { return 4.0 * t * t; }
float cover(float s, float a, float b, float px) { return clamp((min(b, s + px * 0.5) - max(a, s - px * 0.5)) / px, 0.0, 1.0); }
vec4 det1(float l, vec2 uv, float k, vec2 dx, vec2 dy) { return textureGrad(uDet, vec3(uv * k, l), dx * k, dy * k); }
void ground() {
  float dist = length(vW - cameraPosition);
  vec4 geo = texture2D(uGeo, vGeo); vec2 g = geo.xy * 2.0 - 1.0;
  g *= abs(g) * 4.0;                       // eğim (dy/dx, dy/dz), karekök kodlu
  vec3 base = normalize(vec3(-g.x, 1.0, -g.y));
  float slope = length(g);
  vec2 mu = (vW.xz - uMap.xy) * uMap.zw;
  vec3 m = texture2D(uMapA, mu).rgb;
  if (uFade > 0.0) m = mix(m, texture2D(uMapB, mu).rgb, uFade);

  // Büyük ölçekli kırılım: 1-14 m'lik tonlar (döşeme tekrarı ve düz boya görünümü olmasın)
  float n1 = clamp((texture(uDet, vec3(vW.xz * 0.071, 3.0)).g - 0.35) * 2.5, 0.0, 1.0);
  #ifndef FP_LITE
  float n2 = clamp((texture(uDet, vec3(vW.zx * 0.0173 + 0.31, 3.0)).g - 0.35) * 2.5, 0.0, 1.0);
  #endif
  float n3 = clamp((texture(uDet, vec3(vW.xz * 0.23 + 0.17, 3.0)).g - 0.35) * 2.5, 0.0, 1.0);
  gTile = n1 * 8.0;

  float L = dot(m, vec3(0.2126, 0.7152, 0.0722)), hi = max(m.r, max(m.g, m.b)), sat = (hi - min(m.r, min(m.g, m.b))) / max(hi, 1e-3);
  float white = smoothstep(0.17, 0.36, L) * (1.0 - smoothstep(0.24, 0.42, sat));
  vec2 im = texture2D(uWear, (vW.xz - uZoneMap.xy) * uZoneMap.zw).rg; float wear = im.r;      // g: imar, gelişen bölgenin otu yeşerir
  float wet = 1.0 - smoothstep(-0.72, -0.44, vW.y + (n3 - 0.5) * 0.16);
  // Katman ağırlıkları: x çim, y toprak, z kaya, w kar; p yaprak, çakıl
  vec4 w; vec2 p;
  float grey = (1.0 - smoothstep(0.16, 0.34, sat)) * (1.0 - smoothstep(0.2, 0.3, L));
  w.z = max(smoothstep(0.52, 0.88, slope + (n3 - 0.5) * 0.35), grey * 0.85 * smoothstep(0.06, 0.3, slope));
  w.w = white * (1.0 - smoothstep(0.9, 1.5, slope + (n3 - 0.5) * 0.5));
  // Sunucunun geçirmediği etek: kaya ve çakıl. Kenarı gürültüyle kırılır
  float veil = geo.a + (n3 - 0.5) * 0.22 * step(0.02, geo.a), bare = smoothstep(0.52, 0.74, veil);
  w.z = max(w.z, bare * 0.92);
  w.w *= 1.0 - bare * smoothstep(0.25, 0.7, slope) * 0.8;
  w.z *= 1.0 - w.w;
  p.y = (1.0 - smoothstep(-0.36, -0.14, vW.y + (n3 - 0.5) * 0.2)) * (1.0 - w.z * 0.75);
  p.y = max(p.y, smoothstep(0.10, 0.42, veil) * (1.0 - bare) * (1.0 - w.z) * (1.0 - w.w * 0.8) * 0.85);
  w.w *= 1.0 - p.y * 0.6;
  float rest = max(0.0, 1.0 - w.z - w.w - p.y);
  w.y = rest * clamp(max(wear * 1.25 - (1.0 - n3) * 0.45, smoothstep(0.66, 0.9, n1 * 0.62 + n3 * 0.45) * 0.62 + smoothstep(0.12, 0.5, slope) * 0.25), 0.0, 1.0);
  w.w = max(0.0, w.w - w.w * wear * 0.6);
  w.y = max(w.y, white * wear * 0.55 * rest);
  rest = max(0.0, rest - w.y);
  p.x = rest * smoothstep(1.02, 1.5, m.r / max(m.g, 1e-3));
  w.x = rest - p.x;

  vec2 dX = dFdx(vW.xz), dY = dFdy(vW.xz);
  vec3 c = vec3(0.0), n = vec3(0.0); float ro = 0.0, lum = 0.0;
  #ifdef FP_LITE
  vec4 s = w; vec2 t = p; vec4 d1; float meso = 0.80 + 0.40 * mix(n1, n3, 0.45);
  if (w.z > max(max(w.x, w.y), max(w.w, max(p.x, p.y)))) {      // kaya: baskın yönden izdüşüm, dik yüzeyde uzamaz
    vec3 a = abs(base), W = vW * 0.30, Wx = dFdx(vW) * 0.30, Wy = dFdy(vW) * 0.30;
    if (a.y > 0.62) { d1 = textureGrad(uDet, vec3(W.xz, 2.0), Wx.xz, Wy.xz); n = vec3(d1.b - 0.5, 0.0, d1.a - 0.5); }
    else if (a.x > a.z) { d1 = textureGrad(uDet, vec3(W.zy, 2.0), Wx.zy, Wy.zy); n = vec3(0.0, d1.a - 0.5, d1.b - 0.5); }
    else { d1 = textureGrad(uDet, vec3(W.xy, 2.0), Wx.xy, Wy.xy); n = vec3(d1.b - 0.5, d1.a - 0.5, 0.0); }
    n *= 2.6;
  } else {
    if (p.y > max(max(w.x, w.y), max(w.w, p.x))) d1 = det1(5.0, vW.xz, 0.62, dX, dY);
    else if (w.w > max(max(w.x, w.y), p.x)) d1 = det1(3.0, vW.xz, 0.36, dX, dY);
    else if (w.y > max(w.x, p.x)) d1 = det1(1.0, vW.xz, 0.40, dX, dY);
    else if (p.x > w.x) d1 = det1(4.0, vW.xz, 0.80, dX, dY);
    else d1 = det1(0.0, vW.xz, 0.78, dX, dY);
    n = 1.6 * vec3(d1.b - 0.5, 0.0, d1.a - 0.5);
  }
  float v1 = ratio(d1.r); lum = mix(v1, 1.0, w.w);
  c = w.x * yeserDogrusal(m, im.g * uYesil) * mix(vec3(0.74, 0.96, 0.84), vec3(1.42, 1.08, 0.66), clamp(d1.g + (n1 - 0.5) * 0.35, 0.0, 1.0)) * meso
    + w.y * mix(vec3(0.155, 0.112, 0.070), L * vec3(1.35, 1.0, 0.68), 0.35)
    + w.z * mix(vec3(0.138, 0.127, 0.112), mix(vec3(L) * vec3(1.06, 1.0, 0.92), m, 0.40), 0.5) * (0.78 + 0.44 * n3)
    + w.w * mix(m, vec3(L) * vec3(0.97, 1.0, 1.05), 0.4) * vec3(0.965, 0.99, 1.03)
    + p.x * m * mix(vec3(0.72, 0.74, 0.8), vec3(1.42, 0.98, 0.62), d1.g) * meso
    + p.y * mix(vec3(0.165, 0.150, 0.125), vec3(L), 0.30);
  c *= v1;
  ro = dot(w, vec4(0.88, 0.93, 0.80, 0.62)) + dot(p, vec2(0.78, 0.74));
  vec2 fd = abs(vW.xz - uFoot);            // ayak ve nal izi: burada yalnız koyulaşma
  if (max(fd.x, fd.y) < 23.0) c *= 1.0 - texture2D(uTracks, vW.xz / 48.0).b * (1.0 - smoothstep(18.0, 23.0, max(fd.x, fd.y))) * (w.w * 0.24 + (w.x + p.x) * 0.16);
  #else
  vec4 h = vec4(0.0); vec2 q = vec2(0.0);  // katman yükseklikleri (karışımda üstte kalan)
  vec4 cg, cs, cr, cw, cl, cp; vec3 rN = vec3(0.0);
  if (w.x > 0.01) { cg = det(0.0, vW.xz * 0.78, dX * 0.78, dY * 0.78); h.x = cg.r; }
  if (w.y > 0.01) { cs = det(1.0, vW.xz * 0.40, dX * 0.40, dY * 0.40); h.y = cs.r; }
  if (w.w > 0.01) { cw = det(3.0, vW.xz * 0.36, dX * 0.36, dY * 0.36); h.w = cw.r; }
  if (p.x > 0.01) { cl = det(4.0, vW.xz * 0.80, dX * 0.80, dY * 0.80); q.x = cl.r; }
  if (p.y > 0.01) { cp = det(5.0, vW.xz * 0.62, dX * 0.62, dY * 0.62); q.y = cp.r; }
  if (w.z > 0.01) {                        // kaya: üç yönden izdüşüm, dik yüzeyde uzamaz
    vec3 a = pow(abs(base), vec3(5.0)); a /= a.x + a.y + a.z;
    vec3 W = vW * 0.30, Wx = dFdx(vW) * 0.30, Wy = dFdy(vW) * 0.30;
    cr = vec4(0.0);
    if (a.x > 0.05) { vec4 t = textureGrad(uDet, vec3(W.zy, 2.0), Wx.zy, Wy.zy); cr += t * a.x; rN += vec3(0.0, t.a - 0.5, t.b - 0.5) * a.x; }
    if (a.y > 0.05) { vec4 t = textureGrad(uDet, vec3(W.xz, 2.0), Wx.xz, Wy.xz); cr += t * a.y; rN += vec3(t.b - 0.5, 0.0, t.a - 0.5) * a.y; }
    if (a.z > 0.05) { vec4 t = textureGrad(uDet, vec3(W.xy, 2.0), Wx.xy, Wy.xy); cr += t * a.z; rN += vec3(t.b - 0.5, t.a - 0.5, 0.0) * a.z; }
    cr /= max(a.x * step(0.05, a.x) + a.y * step(0.05, a.y) + a.z * step(0.05, a.z), 1e-3);
    // Yakında ince ikinci ölçek (baskın yönden): burnunun dibindeki kaya bulanık kalmaz
    float nk = 1.0 - smoothstep(9.0, 22.0, dist);
    if (nk > 0.0) {
      bool ax = a.x > a.y && a.x > a.z, ay = !ax && a.y > a.z;
      vec2 fu = (ax ? W.zy : ay ? W.xz : W.xy) * 3.7, fx = (ax ? Wx.zy : ay ? Wx.xz : Wx.xy) * 3.7, fy = (ax ? Wy.zy : ay ? Wy.xz : Wy.xy) * 3.7;
      vec4 t = textureGrad(uDet, vec3(fu + 0.37, 2.0), fx, fy);
      vec2 b = (t.ba - 0.5) * 0.7 * nk;
      cr.r *= mix(1.0, 0.45 + 1.1 * t.r, nk);
      rN += ax ? vec3(0.0, b.y, b.x) : ay ? vec3(b.x, 0.0, b.y) : vec3(b, 0.0);
    }
    h.z = cr.r;
  }
  // Yükseklikle keskin karışım: çim toprağın üstünden, çakıl kumun arasından çıkar
  vec4 s = w + h * 0.55 * step(0.01, w); vec2 t = p + q * 0.55 * step(0.01, p);
  float top = max(max(max(s.x, s.y), max(s.z, s.w)), max(t.x, t.y)) - 0.22;
  s = max(s - top, 0.0) * step(0.01, w); t = max(t - top, 0.0) * step(0.01, p);
  float sum = 1.0 / (s.x + s.y + s.z + s.w + t.x + t.y);
  s *= sum; t *= sum;

  float meso = 0.80 + 0.40 * mix(n1, n3, 0.45), big = 0.9 + 0.2 * n2;
  if (s.x > 0.0) {
    float v = ratio(cg.r); vec3 tint = mix(vec3(0.74, 0.96, 0.84), vec3(1.42, 1.08, 0.66), clamp(cg.g + (n1 - 0.5) * 0.35, 0.0, 1.0));
    c += s.x * yeserDogrusal(m, im.g * uYesil) * v * tint * meso * big; n += s.x * 1.5 * vec3(cg.b - 0.5, 0.0, cg.a - 0.5); ro += s.x * 0.88; lum += s.x * v;
  }
  if (s.y > 0.0) {
    float v = ratio(cs.r); vec3 b = mix(vec3(0.155, 0.112, 0.070), L * vec3(1.35, 1.0, 0.68), 0.35);
    c += s.y * b * v * mix(vec3(0.88, 0.92, 1.0), vec3(1.16, 1.03, 0.84), cs.g) * (0.86 + 0.28 * n3); n += s.y * 1.7 * vec3(cs.b - 0.5, 0.0, cs.a - 0.5); ro += s.y * 0.93; lum += s.y * v;
  }
  if (s.z > 0.0) {
    float v = ratio(cr.r); vec3 b = mix(vec3(0.138, 0.127, 0.112), mix(vec3(L) * vec3(1.06, 1.0, 0.92), m, 0.40), 0.5);
    c += s.z * b * v * mix(vec3(0.90, 0.95, 1.06), vec3(1.14, 1.06, 0.84), cr.g) * (0.78 + 0.44 * n3) * big; n += s.z * 2.6 * rN; ro += s.z * 0.80; lum += s.z * v;
  }
  if (s.w > 0.0) {
    float v = ratio(cw.r);
    c += s.w * mix(m, vec3(L) * vec3(0.97, 1.0, 1.05), 0.4) * v * mix(vec3(0.90, 0.96, 1.06), vec3(1.03, 1.02, 1.0), cw.g) * (0.93 + 0.14 * n3); n += s.w * 1.5 * vec3(cw.b - 0.5, 0.0, cw.a - 0.5); ro += s.w * 0.62; lum += s.w;
  }
  if (t.x > 0.0) {
    float v = ratio(cl.r);
    c += t.x * m * v * mix(vec3(0.72, 0.74, 0.8), vec3(1.42, 0.98, 0.62), cl.g) * meso; n += t.x * 1.6 * vec3(cl.b - 0.5, 0.0, cl.a - 0.5); ro += t.x * 0.78; lum += t.x * v;
  }
  if (t.y > 0.0) {
    float v = ratio(cp.r); vec3 b = mix(vec3(0.165, 0.150, 0.125), vec3(L), 0.30);
    c += t.y * b * v * mix(vec3(0.86, 0.94, 1.06), vec3(1.18, 1.03, 0.82), cp.g); n += t.y * 1.8 * vec3(cp.b - 0.5, 0.0, cp.a - 0.5); ro += t.y * 0.74; lum += t.y * v;
  }

  // Ayak ve nal izi (flora.js'in ezilme dokusu): karda açılan çukur, çimende ezik ton
  vec2 fd = abs(vW.xz - uFoot);
  float nearFoot = 1.0 - smoothstep(18.0, 23.0, max(fd.x, fd.y));
  if (nearFoot > 0.0) {
    vec3 tr = texture2D(uTracks, vW.xz / 48.0).rgb;
    // Karda tek düz oluk değil, üst üste binen basışlar: kenarı ve dibi kar dokusuyla kırılır
    float raw = tr.b * nearFoot, press = mix(raw, smoothstep(0.18, 0.62, raw * (0.55 + 0.9 * n1) + (textureGrad(uDet, vec3(vW.xz * 1.15, 1.0), dX * 1.15, dY * 1.15).r - 0.5) * 0.9 * step(0.02, raw)), s.w), edge = press * (1.0 - press) * 4.0;
    vec2 away = tr.rg * 2.0 - 1.0;
    c *= 1.0 - press * (s.w * 0.20 + (s.x + t.x) * 0.16);
    c = mix(c, c * vec3(0.86, 0.95, 1.10), press * s.w);
    n.xz -= away * edge * s.w * 1.5;
  }
  #endif

  // Bölge sınırı: ince hendek, iki yanında sahibinin renginde toz boya. Aynı sahibin iç sınırı yalnız soluk iz.
  gGlow = vec3(0.0);
  vec2 zu = (vW.xz - uZoneMap.xy) * uZoneMap.zw;
  if (texture2D(uEdge, zu).r * ${EDGE_MAX.toFixed(2)} < 1.3) {
    // Dört komşu hücrenin işaretli uzaklığı: çizgi hücre basamaklarına uymaz, düz akar
    vec2 zg = zu / (uZoneMap.zw * ${ZT.toFixed(2)}) - 0.5, zf = fract(zg);
    ivec2 zi = ivec2(floor(zg));
    vec2 id = texelFetch(uZone, ivec2(zg + 0.5), 0).rg;
    vec4 e4;
    for (int k = 0; k < 4; k++) {
      ivec2 q4 = zi + ivec2(k & 1, k >> 1);
      e4[k] = texelFetch(uEdge, q4, 0).r * (abs(texelFetch(uZone, q4, 0).r - id.g) < 0.002 ? -${EDGE_MAX.toFixed(2)} : ${EDGE_MAX.toFixed(2)});
    }
    float d = mix(mix(e4.x, e4.y, zf.x), mix(e4.z, e4.w, zf.x), zf.y);
    vec2 dn = vec2(mix(e4.y - e4.x, e4.w - e4.z, zf.y), mix(e4.z - e4.x, e4.w - e4.y, zf.x)) / ${ZT.toFixed(2)};
    float px = clamp(abs(dot(dn, dX)) + abs(dot(dn, dY)), 0.012, 0.8);        // pikselin çizgiye dik boyu
    if (d < 0.0) { id = id.gr; d = -d; }
    vec4 own = texture2D(uOwner, vec2(id.r * 0.99609375 + 0.001953125, 0.5)), oth = texture2D(uOwner, vec2(id.g * 0.99609375 + 0.001953125, 0.5));
    float keep = (1.0 - smoothstep(0.5, 0.95, slope)) * step(-0.5, vW.y) * (1.0 - smoothstep(0.7, 1.3, vW.y));   // dağın sırtına boya sürülmez
    float differ = step(0.02, dot(abs(own - oth), vec4(1.0)));
    float grit = smoothstep(0.50, 0.84, lum * 0.30 + det1(5.0, vW.xz, 1.3, dX, dY).r * 0.75);   // toz boya: otun, taşın tepesinde tutunur, arada dökülür
    float line = cover(d, -0.05, 0.05, px), band = cover(d, 0.07, 0.27 + px * 0.35, px);
    float wash = (1.0 - smoothstep(0.2, 1.2, d)) * 0.08;
    vec3 col = mix(vec3(0.42, 0.37, 0.27), own.rgb, own.a * mix(0.35, 1.0, differ));
    float a = mix(line * 0.16, max(band * mix(0.16, 0.78, grit), wash), differ) * keep * mix(0.45, 1.0, max(own.a, 1.0 - differ));
    c = mix(c, col * (0.34 + 0.46 * min(lum, 1.6)), a);
    c *= 1.0 - 0.62 * line * differ * keep;
    gGlow = col * a * differ * uGlow;
  }

  float damp_ = max(wet, uRain * (0.55 + 0.45 * n3) * (1.0 - s.w));
  c *= mix(1.0, 0.60, damp_); ro = mix(ro, mix(0.30, 0.55, clamp(lum - 0.4, 0.0, 1.0)), damp_ * (1.0 - s.w * 0.7));
  // Su birikintisi: düz yerin çukurunda, toprakta ve patikada daha çok; göğü yansıtır
  float pud = uRain * (1.0 - smoothstep(0.05, 0.15, slope)) * smoothstep(0.05, 0.25, vW.y + 0.3) * (1.0 - s.w) * (1.0 - s.z)
            * smoothstep(0.665, 0.725, (1.0 - n1) * 0.52 + (1.0 - n3) * 0.42 + (s.y + t.y) * 0.16 - lum * 0.06);
  gSu = pud; c = mix(c, vec3(0.24, 0.27, 0.30), pud); ro = mix(ro, 0.05, pud); n = mix(n, vec3(0.0), pud * 0.96);
  if (pud > 0.05 && uYagis > 0.02 && dist < 14.0) n.xz -= (damla(vW.xz * 3.1, uTime, uYagis) + damla(vW.xz * 4.3 + 2.7, uTime * 1.2, uYagis)) * 0.30 * pud * smoothstep(14.0, 5.0, dist);
  base = normalize(mix(base, vec3(0.0, 1.0, 0.0), pud * 0.9));
  gAo = geo.b * mix(1.0, clamp(0.52 + 0.48 * lum, 0.45, 1.1), 1.0 - smoothstep(12.0, 40.0, dist));
  gBase = base; gN = normalize(base + n - base * dot(n, base));
  gRough = ro;
  gCol = c;
}`;

// FP_LITE: pürüzlü zeminin gök yansıması ayrıca süzülmez, gökten gelen dağınık ışık onun yerine de geçer (iki kat doku okuması düşer)
const LITE_ENV = THREE.ShaderChunk.lights_fragment_maps
  .replace('irradiance += getIBLIrradiance( geometryNormal );', 'vec3 ibl = getIBLIrradiance( geometryNormal ); irradiance += ibl;')
  .replace('vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );', `
    #ifdef FP_LITE
      vec3 iblRadiance = ibl * RECIPROCAL_PI;
    #else
      vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
    #endif`);

/** Malzemeye araziyi ekler; gölge geçişi de aynı köşe kodunu kullanır */
function patchShader(mat, uniforms, color) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
      .replace('#include <begin_vertex>', 'vec3 transformed = terrain(); vW = transformed;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);');
    if (!color) return;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG_HEAD}`)
      .replace('#include <map_fragment>', 'ground(); diffuseColor.rgb = gCol;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = 0.55 * gSu;')          // birikinti: dik bakışta da göğü yansıtır
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gN, 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gGlow;')
      .replace('#include <lights_fragment_maps>', LITE_ENV)
      .replace('#include <aomap_fragment>', `reflectedLight.indirectDiffuse *= gAo; reflectedLight.directDiffuse *= mix(1.0, gAo, 0.4);
        #if NUM_DIR_LIGHTS > 0
          float facing = smoothstep(-0.06, 0.10, dot((viewMatrix * vec4(gBase, 0.0)).xyz, directionalLights[0].direction));   // güneşe sırtı dönük yamaçta pürüz parlamasın
          reflectedLight.directDiffuse *= facing; reflectedLight.directSpecular *= facing;
        #endif`);
  };
  mat.customProgramCacheKey = () => `fpGround${color ? 1 : 0}`;
  return mat;
}

// ------------------------------------------------------------------ sınır kazıkları

const STAKE_GAP = 3.8;                     // iki kazık arası (m)
const STAKE_VERT = /* glsl */`
uniform sampler2D uOwner; uniform float uTime, uWind;
attribute vec4 aAt, aSide; attribute float aPart; attribute vec3 aCol;    // aAt: konum + yön; aSide: iki yanın bölgesi, boy, eğiklik
varying vec4 vPaint;
vec3 stake(vec3 v) {
  vec4 a = texture2D(uOwner, vec2(aSide.x * 0.99609375 + 0.001953125, 0.5)), b = texture2D(uOwner, vec2(aSide.y * 0.99609375 + 0.001953125, 0.5));
  vec4 own = aPart > 0.0 ? a : b;
  float show = step(0.02, dot(abs(a - b), vec4(1.0))) * (1.0 - smoothstep(58.0, 72.0, distance(aAt.xyz, cameraPosition)));
  vPaint = vec4(aPart == 0.0 ? aCol : own.rgb * aCol, aPart == 0.0 ? 0.0 : 1.0);
  if (aPart != 0.0) {
    float k = abs(v.x) * 3.0, w = uTime * (2.0 + uWind * 5.0) + aAt.x * 3.1 + aAt.z * 1.7;
    v.z += (sin(w - k * 2.6) * 0.045 + 0.05 * uWind) * k; v.y -= k * k * 0.03;
    v *= own.a;                              // sahipsiz yanda flama yok
  }
  v.xz += v.y * vec2(aSide.w, -aSide.w * 0.6);
  v *= show * aSide.z;
  return aAt.xyz + vec3(aAt.w * v.x + sqrt(1.0 - aAt.w * aAt.w) * v.z, v.y, -sqrt(1.0 - aAt.w * aAt.w) * v.x + aAt.w * v.z);
}`;

/** Kuşbakışındaki sınır çizgisinin göz hizasındaki eşi: iki yanında komşuların renginde küçük flama taşıyan kazıklar */
function buildStakes() {
  const at = [], side = [], up = {};
  for (const e of store.continent.edges) {
    if (e.zoneB < 0) continue;
    let next = STAKE_GAP * 0.5;
    for (let k = 0; k + 1 < e.path.length; k++) {
      const ax = e.path[k][0] / LX, az = e.path[k][1] / LY, dx = e.path[k + 1][0] / LX - ax, dz = e.path[k + 1][1] / LY - az, l = hypot(dx, dz);
      for (; next < l; next += STAKE_GAP) {
        const x = ax + (dx * next) / l, z = az + (dz * next) / l, y = terrainY(x, z);
        if (y < -0.2 || y > 0.9 || ground.distance(x, z) < 0.25 || ground.normal(x, z, up).y < 0.85 || onDeck(G, x, z, 1.4)) continue;
        // Flamalar sınıra dik durur; +x yanı hangi bölgedeyse onun rengi
        let nx = -dz / l, nz = dx / l;
        if (nz > 0) { nx = -nx; nz = -nz; }  // yön (cos) tek başına yetsin: sin >= 0
        const a = zoneIndex(G, x + nx * 0.5, z + nz * 0.5), b = zoneIndex(G, x - nx * 0.5, z - nz * 0.5), r = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453, q = r - Math.floor(r);
        if (a === b) continue;
        at.push(x, y - 0.03, z, nx);
        side.push(a / 255, b / 255, 0.88 + q * 0.26, (q - 0.5) * 0.16);
      }
      next -= l;
    }
  }
  const pos = [], part = [], col = [], idx = [], nor = [];
  const quad = (p, c, w, n) => { const k = pos.length / 3; for (const v of p) { pos.push(...v); part.push(w); col.push(...c); nor.push(...n); } idx.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  const R = 0.032, T = 0.7, wood = [0.13, 0.085, 0.05], cut = [0.34, 0.25, 0.16];
  for (let i = 0; i < 4; i++) {               // dört köşe kazık, ucu yontulmuş
    const c0 = [[-1, -1], [1, -1], [1, 1], [-1, 1]][i], c1 = [[1, -1], [1, 1], [-1, 1], [-1, -1]][i], n = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]][i];
    quad([[c0[0] * R, 0, c0[1] * R], [c0[0] * R * 0.85, T, c0[1] * R * 0.85], [c1[0] * R * 0.85, T, c1[1] * R * 0.85], [c1[0] * R, 0, c1[1] * R]], wood, 0, n);
    quad([[c0[0] * R * 0.85, T, c0[1] * R * 0.85], [0, T + 0.09, 0], [0, T + 0.09, 0], [c1[0] * R * 0.85, T, c1[1] * R * 0.85]], cut, 0, [n[0] * 0.8, 0.6, n[2] * 0.8]);
  }
  for (const s of [1, -1]) for (let i = 0; i < 3; i++) {   // üç dilimli, uca doğru daralan flama
    const x0 = s * (R + i * 0.105), x1 = s * (R + (i + 1) * 0.105), h0 = 0.098 - i * 0.026, h1 = 0.098 - (i + 1) * 0.026, y = T - 0.12, c = [1, 0.9, 0.8][i];
    quad([[x0, y - h0, 0], [x0, y + h0, 0], [x1, y + h1, 0], [x1, y - h1, 0]], [c, c, c], s, [0, 0.35, 0.94]);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  g.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(at), 4));
  g.setAttribute('aSide', new THREE.InstancedBufferAttribute(new Float32Array(side), 4));
  g.setIndex(idx);
  g.instanceCount = at.length / 4;
  const patch = (mat, color) => {
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uOwner: U.uOwner, uTime: U.uTime, uWind: U.uWind });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${STAKE_VERT}`).replace('#include <begin_vertex>', 'vec3 transformed = stake(position);')
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(aAt.w * normal.x + sqrt(1.0 - aAt.w * aAt.w) * normal.z, normal.y, -sqrt(1.0 - aAt.w * aAt.w) * normal.x + aAt.w * normal.z);');
      if (color) s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vPaint;').replace('#include <map_fragment>', 'diffuseColor.rgb = vPaint.rgb;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vPaint.rgb * vPaint.a * 0.10;');
    };
    mat.customProgramCacheKey = () => `fpStake${color ? 1 : 0}`;
    return mat;
  };
  const m = new THREE.Mesh(g, patch(new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, side: THREE.DoubleSide }), true));
  m.name = 'fpStakes';
  m.customDepthMaterial = patch(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), false);
  m.frustumCulled = false;
  m.receiveShadow = true;
  return m;
}

// ------------------------------------------------------------------ modül durumu

let G = null;              // { meta, H, cols, rows, sx, sz, ... } bu haritanın verisi
let mesh = null, stakes = null, U = null, nodes = null, aNode = null, nCount = 0;
let texA = null, season = '', onceki = '', want = '', fading = 0, incoming = null;
let ownerTex = null, ownerNow = null, ownerWant = null, ownerKey = [], ownerMoving = false;
let wearTex = null, wearSig = -1, kademeler = [];          // bölge → yumuşatılmış kademe (1..5)
let imarSurum = -1, imarKirli = false, imarAn = 0;
const imarKutu = [0, 0, 0, 0];
let qVersion = -1;
const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), box = new THREE.Box3(), tint = new THREE.Color();

const texture = (data, w, h, format, type, filter = THREE.LinearFilter) => {
  const t = new THREE.DataTexture(data, w, h, format, type);
  t.magFilter = t.minFilter = filter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
};

// ---- yükleme

async function buildField() {
  const job = { part: 'field', dir: DIR, mapId: store.mapId, cont: store.continent, grid: store.terrainGrid };
  const [pack, F] = await Promise.all([loadPack(`${DIR}map_${store.mapId}.kfp`), compute('./ground_data.js', job)]);
  G = { M: pack.meta, ...F };
  G.heightTex = texture(G.half, G.cols, G.rows, THREE.RGFormat, THREE.HalfFloatType);     // R metre, G engel örtüsü
  G.geoTex = texture(G.geo, G.cols, G.rows, THREE.RGBAFormat, THREE.UnsignedByteType);
  G.zoneTex = texture(G.zone, G.zw, G.zh, THREE.RGFormat, THREE.UnsignedByteType, THREE.NearestFilter);
  G.edgeTex = texture(G.edge, G.zw, G.zh, THREE.RedFormat, THREE.UnsignedByteType);
}

/** Büyük renk dokusunu şerit şerit yükler: tek parça yükleme 20+ ms takılma yapar */
async function loadMap(ctx, name) {
  const bmp = await loadBitmap(`${DIR}map_${store.mapId}_${name}.webp`), W = bmp.width, HH = bmp.height;
  const src = new THREE.Texture(bmp), dst = new THREE.DataTexture(null, W, HH);
  src.flipY = false;
  src.colorSpace = dst.colorSpace = THREE.SRGBColorSpace;
  dst.magFilter = THREE.LinearFilter;
  dst.minFilter = THREE.LinearMipmapLinearFilter;
  dst.anisotropy = ctx.quality.tier === 'high' ? 8 : 4;
  dst.generateMipmaps = true;
  dst.source.dataReady = false;                       // yalnız yer ayır
  dst.needsUpdate = true;
  ctx.renderer.initTexture(dst);
  dst.generateMipmaps = false;
  const rect = new THREE.Box2(), pos = new THREE.Vector2(), S = 256, harita = G;
  try {
    for (let y = 0; y < HH; y += S) {
      await turn(); await nextFrame();                  // mevsim dönünce kuşbakışında da koşar: kayan kamerayı bekler
      if (!G || G !== harita) return dst;               // zemin bırakıldı ya da yenisi kuruldu
      rect.min.set(0, y); rect.max.set(W, Math.min(HH, y + S)); pos.set(0, y);
      if (y + S >= HH) dst.generateMipmaps = true;      // son şeritten sonra küçük kademeler
      ctx.renderer.copyTextureToTexture(src, dst, rect, pos);
    }
    return dst;
  } finally { src.dispose(); bmp.close(); }
}

/** Yakın ayrıntı dizi dokusu; katman katman yüklenir (24 MB tek seferde takılma yapar) */
async function loadDetail(ctx) {
  const tier = ctx.quality.tier, D = await compute('./ground_data.js', { part: 'detail', dir: DIR, eco: tier === 'eco' });
  const t = new THREE.DataArrayTexture(D.data, D.size, D.size, D.layers);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = Math.min(ctx.renderer.capabilities.getMaxAnisotropy(), tier === 'high' ? 12 : tier === 'balanced' ? 6 : 2);
  t.generateMipmaps = true;                           // arada değişmesin: three o zaman dokuyu boş baştan kurar
  for (let l = 0; l < D.layers; l++) {
    await nextFrame();
    t.addLayerUpdate(l);
    t.needsUpdate = true;
    ctx.renderer.initTexture(t);
  }
  t.image.data = null;                                // kopyası bellekte kalmasın
  return t;
}

// ------------------------------------------------------------------ sorgular (ctx.ground)

/** Çizilen en ince ağla aynı üçgenlerden yükseklik */
function terrainY(x, z) {
  const { M, H, cols, rows } = G;
  const u = clamp((x - M.x0) / G.sx, 0, cols - 1.001), v = clamp((z - M.z0) / G.sz, 0, rows - 1.001);
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * cols + i;
  return a + b < 1 ? H[k] + (H[k + 1] - H[k]) * a + (H[k + cols] - H[k]) * b
    : H[k + cols + 1] + (H[k + cols] - H[k + cols + 1]) * (1 - a) + (H[k + 1] - H[k + cols + 1]) * (1 - b);
}

const inland = (x, z) => {
  const i = clamp(Math.round((x - G.M.x0) / G.sx), 0, G.cols - 1), j = clamp(Math.round((z - G.M.z0) / G.sz), 0, G.rows - 1);
  return !G.sea[j * G.cols + i];
};

const ground = {
  /** Yürünebilir zemin yüksekliği (m): arazi, köprü tablası, donmuş göl */
  height(x, z) {
    const h = terrainY(x, z);
    if (h > -0.05) { const d = G.bridges.length ? onDeck(G, x, z, DECK.wide) : 0; return d > h ? d : h; }
    const d = onDeck(G, x, z, DECK.open);
    if (d) return d;
    for (let i = 0; i < G.bridges.length; i++) {      // sunucu, köprünün çevresindeki dairede birlikleri yürütür
      const b = G.bridges[i];
      if (((x - b.x) * LX) ** 2 + ((z - b.z) * LY) ** 2 < 784) return -0.05;
    }
    return store.lakesFrozen && h < ICE_Y && inland(x, z) ? ICE_Y : h;
  },
  /** Arazi engeline işaretli uzaklık (m): > 0 yürünür, < 0 engelin içi. Yumuşatılmıştır. */
  distance(x, z) {
    const { M, cols, rows } = G, f = store.lakesFrozen ? G.ice : G.open;
    const u = clamp((x - M.x0) / G.sx, 0, cols - 1.001), v = clamp((z - M.z0) / G.sz, 0, rows - 1.001);
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * cols + i;
    return (f[k] * (1 - a) + f[k + 1] * a) * (1 - b) + (f[k + cols] * (1 - a) + f[k + cols + 1] * a) * b;
  },
  blocked(x, z) { return ground.distance(x, z) < 0; },
  /** Yüzey normali; out: { x, y, z } */
  normal(x, z, out) {
    const e = 0.3, dx = (ground.height(x + e, z) - ground.height(x - e, z)) / (2 * e), dz = (ground.height(x, z + e) - ground.height(x, z - e)) / (2 * e);
    const l = 1 / Math.sqrt(dx * dx + dz * dz + 1);
    out.x = -dx * l; out.y = l; out.z = -dz * l;
    return out;
  },
};

// ------------------------------------------------------------------ sahiplik ve aşınma

/** Bölge sahibi değişince renk ~1 sn'de geçer */
function syncOwners() {
  const zones = store.continent.zones.length, own = store.zoneOwners || [];
  for (let i = 0; i < zones; i++) {
    const c = store.players?.[own[i]]?.color || '';
    if (ownerKey[i] === c) continue;
    ownerKey[i] = c;
    if (c) { tint.set(c); ownerWant[i * 4] = tint.r; ownerWant[i * 4 + 1] = tint.g; ownerWant[i * 4 + 2] = tint.b; }
    ownerWant[i * 4 + 3] = c ? 1 : 0;
    ownerMoving = true;
  }
}

function moveOwners(dt) {
  if (!ownerMoving) return;
  const px = ownerTex.image.data;
  ownerMoving = false;
  for (let i = 0; i < ownerNow.length; i++) {
    const w = ownerWant[i];
    let v = damp(ownerNow[i], w, 4, dt);
    if (Math.abs(v - w) < 0.003) v = w; else ownerMoving = true;
    ownerNow[i] = v; px[i] = v * 255 + 0.5;
  }
  ownerTex.needsUpdate = true;
}

/** (x, z) çevresine yumuşak kenarlı aşınma */
function stampWear(x, z, radius, top) {
  const { width: W, height: HH, data } = wearTex.image, k = G.zw * ZT / W, cx = x / k, cz = z / k, r = radius / k;
  const y1 = Math.min(HH - 1, Math.ceil(cz + r)) | 0, i0 = Math.max(0, Math.floor(cx - r)) | 0, i1 = Math.min(W - 1, Math.ceil(cx + r)) | 0, q = 1 / (r * r);
  for (let y = Math.max(0, Math.floor(cz - r)) | 0; y <= y1; y++) {
    const e = (y + 0.5 - cz) * (y + 0.5 - cz) * q;
    for (let i = i0; i <= i1; i++) {
      const d2 = (i + 0.5 - cx) * (i + 0.5 - cx) * q + e;
      if (d2 >= 1) continue;
      const v = (255 * Math.min(top, (1 - Math.sqrt(d2)) * 2.1)) | 0, j = (y * W + i) * 2;
      if (v > data[j]) data[j] = v;
    }
  }
}

/** Yapıların ve kurt inlerinin çevresi çiğnenmiş topraktır; bölge geliştikçe döşeme ve ot onu daraltır (kademe 5'te yarıçapın %45'i). */
function syncWear(dens) {
  const list = store.structures || [], ilk = wearSig === -1;
  for (let i = 0; i < kademeler.length; i++) {          // yarıçap birkaç saniyede oturur
    const h = Math.max(1, imar.kademe(i)), v = ilk ? h : damp(kademeler[i], h, 1.1, 0.1);
    kademeler[i] = Math.abs(v - h) < 0.03 ? h : v;
  }
  let sig = list.length + (dens ? dens.length * 977 : 0);
  for (let i = 0; i < list.length; i++) sig = (Math.imul(sig, 31) + list[i].id * 7 + list[i].code + (list[i].level || 1) * 131 + (kademeler[list[i].zoneId] * 40 | 0) * 1013) | 0;
  if (sig === wearSig) return;
  wearSig = sig;
  const px = wearTex.image.data;
  for (let i = 0; i < px.length; i += 2) px[i] = 0;
  for (let i = 0; i < list.length; i++) {
    const s = list[i], c = s.code, camp = c >= 11 && c <= 17, o = camp ? 0.5 : 0;      // 2×2 kampların merkezi
    const kad = Math.max(kademeler[s.zoneId] || 1, c > 10 ? Math.min(5, s.level || 1) : 1);          // tek başına yükselmiş karakolun çevresi de çimenlenir
    stampWear(grid2x(s.gx + o, s.gy + o), grid2z(s.gx + o, s.gy + o), (c === 99 ? 5 : camp ? 2.9 : c <= 2 ? 1.1 : 2) * (1 - 0.1375 * (kad - 1)), c <= 2 ? 0.6 : 0.95);
  }
  // İnin koyu taş tabanı çimende keskin kenarlı leke gibi durmasın: çevresi eşelenmiş toprak
  if (dens) for (let i = 0; i < dens.length; i++) stampWear(lx2x(dens[i].wx), ly2z(dens[i].wy), 3.6, 0.95);
  wearTex.needsUpdate = true;
}

/** İmar haritası (scene/canli.js) aşınma dokusunun ikinci kanalına yazılır: ek doku birimi gerekmez, flora.js de buradan okur. Yalnız değişen kutu. */
function syncImar() {
  imar.guncelle(store.structures, store.continent);
  if (!imar.veri || imar.surum === imarSurum) { if (!imarKirli) return; }
  else {
    const K = imar.kutu, B = imarKutu;
    if (imar.surum !== imarSurum + 1 || imarSurum < 0) { B[0] = B[1] = 0; B[2] = imar.w - 1; B[3] = imar.h - 1; }
    else if (!imarKirli) for (let i = 0; i < 4; i++) B[i] = K[i];
    else { B[0] = Math.min(B[0], K[0]); B[1] = Math.min(B[1], K[1]); B[2] = Math.max(B[2], K[2]); B[3] = Math.max(B[3], K[3]); }
    imarSurum = imar.surum; imarKirli = true;
  }
  if (imar.akiyor && fp.now - imarAn < 130) return;
  imarAn = fp.now; imarKirli = false;
  const { width: W, height: HH, data } = wearTex.image, { veri, w, h } = imar, kx = w * G.zw * ZT / imar.genis / W, ky = h * G.zh * ZT / imar.derin / HH, B = imarKutu;
  const x0 = Math.max(0, Math.floor((B[0] - 1) / kx)), x1 = Math.min(W - 1, Math.ceil((B[2] + 2) / kx)), y1 = Math.min(HH - 1, Math.ceil((B[3] + 2) / ky));
  for (let y = Math.max(0, Math.floor((B[1] - 1) / ky)); y <= y1; y++) {
    const v = Math.min(h - 1.001, Math.max(0, (y + 0.5) * ky - 0.5)), j = v | 0, b = v - j, r = j * w;
    for (let x = x0, o = (y * W + x0) * 2 + 1; x <= x1; x++, o += 2) {
      const u = Math.min(w - 1.001, Math.max(0, (x + 0.5) * kx - 0.5)), i = r + (u | 0), a = u - (u | 0), p = veri[i], q = veri[i + w];
      data[o] = (p + (veri[i + 1] - p) * a) * (1 - b) + (q + (veri[i + w + 1] - q) * a) * b + 0.5;
    }
  }
  wearTex.needsUpdate = true;
}

// ------------------------------------------------------------------ kademe seçimi

let ex = 0, ey = 0, ez = 0, lod0 = 36;

function push(x, y, step, force) {
  if (nCount >= MAX_NODES) return;
  const i = nCount++ * 4;
  nodes[i] = x; nodes[i + 1] = y; nodes[i + 2] = step; nodes[i + 3] = force;
}

const nodeDist = (t, l, x, y) => {
  const span = t.span, k = y * t.w + x, { M, sx, sz } = G;
  const x0 = M.x0 + x * span * sx, z0 = M.z0 + y * span * sz;
  const dx = Math.max(x0 - ex, 0, ex - x0 - span * sx), dz = Math.max(z0 - ez, 0, ez - z0 - span * sz), dy = Math.max(t.lo[k] - ey, 0, ey - t.hi[k]);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
};

function seen(t, x, y, d) {
  if (d < 12) return true;                    // arkadaki yakın tepe de gölge düşürür
  const k = y * t.w + x, { M, sx, sz } = G, s = t.span;
  box.min.set(M.x0 + x * s * sx, t.lo[k], M.z0 + y * s * sz);
  box.max.set(M.x0 + (x + 1) * s * sx, t.hi[k], M.z0 + (y + 1) * s * sz);
  return frustum.intersectsBox(box);
}

/** Düğüm bu kademenin menzilindeyse çizilir ve true döner; değilse alanı üst kademe kendi çözünürlüğünde kapatır */
function select(l, x, y) {
  const t = G.tree[l];
  if (x >= t.w || y >= t.h) return true;
  const d = nodeDist(t, l, x, y);
  if (l < LEVELS - 1 && d > lod0 * (1 << l)) return false;
  if (!seen(t, x, y, d)) return true;
  if (l === 0) { push(x * PATCH, y * PATCH, 1, 0); return true; }
  if (d > lod0 * (1 << (l - 1))) { push(x * t.span, y * t.span, 1 << l, 0); return true; }
  for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) {
    const cx = x * 2 + a, cy = y * 2 + b;
    if (!select(l - 1, cx, cy) && seen(G.tree[l - 1], cx, cy, 99)) push(cx * (t.span >> 1), cy * (t.span >> 1), 1 << (l - 1), 1);
  }
  return true;
}

function updateLod(ctx) {
  const cam = ctx.camera;
  cam.updateMatrixWorld();
  const e = cam.matrixWorld.elements;
  ex = e[12]; ey = e[13]; ez = e[14];
  U.uEye.value.set(ex, ey, ez);
  frustum.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  nCount = 0;
  const top = G.tree[LEVELS - 1];
  for (let y = 0; y < top.h; y++) for (let x = 0; x < top.w; x++) select(LEVELS - 1, x, y);
  mesh.geometry.instanceCount = nCount;
  aNode.needsUpdate = true;
}

// ------------------------------------------------------------------ mevsim

async function changeSeason(ctx) {
  want = ctx.season;
  if (incoming) return;                       // süren yükleme bitince son isteğe bakar
  const harita = G;                           // bu arada başka haritanın zemini kurulursa geç gelen doku ona takılmasın
  while (G && G === harita && want !== season) {
    incoming = want;
    let t = null;
    try { t = await loadMap(ctx, incoming); } catch (e) { console.warn('[fp] zemin mevsimi yüklenemedi', e); if (G === harita) want = season; break; }
    if (!G || G !== harita) { t.dispose(); return; }
    U.uMapB.value = t;
    onceki = season; season = incoming;
    if (fp.mode === MODE.RTS) endFade();
    else { fading = 1e-4; while (G && G === harita && fading > 0 && fp.mode !== MODE.RTS) await new Promise((r) => setTimeout(r, 200)); if (G !== harita) return; if (G && fading > 0) endFade(); }
  }
  if (G === harita) incoming = null;
}

function endFade() {
  fading = 0;
  U.uFade.value = 0;
  if (U.uMapB.value === texA) return;
  texA.dispose();
  texA = U.uMapA.value = U.uMapB.value;
}

// ------------------------------------------------------------------ modül

export default {
  name: 'ground',

  async init(ctx) {
    await buildField();
    const M = G.M;

    ownerNow = new Float32Array(256 * 4); ownerWant = new Float32Array(256 * 4); ownerKey = [];
    ownerTex = texture(new Uint8Array(256 * 4), 256, 1, THREE.RGBAFormat, THREE.UnsignedByteType, THREE.NearestFilter);
    const ww = Math.ceil(G.zw / 2), wh = Math.ceil(G.zh / 2);
    wearTex = texture(new Uint8Array(ww * wh * 2), ww, wh, THREE.RGFormat, THREE.UnsignedByteType);      // r: çiğnenmiş toprak, g: imar
    wearSig = imarSurum = -1; imarKirli = false; imarAn = -1e9; kademeler = new Float32Array(store.continent.zones.length).fill(1);

    season = want = ctx.season;
    const [detail, map] = await Promise.all([loadDetail(ctx), loadMap(ctx, season)]);
    texA = map;

    U = {
      uHeight: { value: G.heightTex }, uGeo: { value: G.geoTex }, uZone: { value: G.zoneTex }, uEdge: { value: G.edgeTex },
      uOwner: { value: ownerTex }, uWear: { value: wearTex }, uDet: { value: detail }, uMapA: { value: texA }, uMapB: { value: texA },
      uGrid: { value: new THREE.Vector4(M.x0, M.z0, G.cols - 1, G.rows - 1) }, uStep: { value: new THREE.Vector2(G.sx, G.sz) },
      uMap: { value: new THREE.Vector4(M.x0, M.z0, 1 / (M.x1 - M.x0), 1 / (M.z1 - M.z0)) },
      uZoneMap: { value: new THREE.Vector4(0, 0, 1 / (G.zw * ZT), 1 / (G.zh * ZT)) },
      uEye: { value: new THREE.Vector3() }, uLod0: { value: 36 }, uFade: { value: 0 }, uRain: { value: 0 }, uTime: atmo.uTime, uYagis: atmo.uYagis, uGlow: { value: 0.05 }, uYesil: { value: 0 },
      uTime: { value: 0 }, uWind: { value: 0.3 }, uTracks: { value: null }, uFoot: { value: new THREE.Vector2(1e6, 1e6) },
    };

    // Tek yama: PATCH × PATCH kare; her düğüm bir örnek
    const geo = new THREE.InstancedBufferGeometry(), pos = [], idx = [], S = PATCH + 1;
    for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) pos.push(x, 0, z);
    for (let z = 0; z < PATCH; z++) for (let x = 0; x < PATCH; x++) { const a = z * S + x; idx.push(a, a + S, a + 1, a + 1, a + S, a + S + 1); }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    nodes = new Float32Array(MAX_NODES * 4);
    nodes.set([0, 0, 1, 0]);
    aNode = new THREE.InstancedBufferAttribute(nodes, 4);
    aNode.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aNode', aNode);
    geo.instanceCount = 1;

    const mat = patchShader(new THREE.MeshStandardMaterial({ metalness: 0 }), U, true);
    Object.assign(mat.defines, lite(ctx.quality.tier));
    mat.userData.tierDefines = lite;                    // renderer.js kademe değişmeden önce öteki çeşidi arka planda derler
    mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'fpGround';
    mesh.customDepthMaterial = patchShader(new THREE.MeshDepthMaterial(), U, false);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    stakes = buildStakes();
    mesh.castShadow = stakes.castShadow = ctx.quality.tier === 'high';     // gölge programı ısıtmada derlensin
    ctx.root.add(mesh, stakes);
    qVersion = -1;
    syncOwners(); ownerNow.set(ownerWant); moveOwners(1);
    ground.heightTex = G.heightTex;                     // flora.js de okur (R: metre, G: engel örtüsü)
    { const w = (M.x1 - M.x0) * G.cols / (G.cols - 1), h = (M.z1 - M.z0) * G.rows / (G.rows - 1); ground.heightMap = new THREE.Vector4(M.x0 - w / G.cols / 2, M.z0 - h / G.rows / 2, 1 / w, 1 / h); ground.waterY = M.waterY; }   // dünya xz → heightTex
    ground.mapColor = U.uMapA;                          // water.js: suya yansıyan kıyının rengi (uniform nesnesi)
    ground.wear = U.uWear; ground.wearMap = U.uZoneMap; ground.yesil = U.uYesil;      // flora.js: g kanalı imar, güç mevsime göre
    ground.tracks = U.uTracks; ground.foot = U.uFoot;   // flora.js ezilme dokusunu ve penceresini buraya bağlar
    ctx.ground = ground;
  },

  enter(ctx) { if (ctx.season !== want) changeSeason(ctx); },

  onSeason(ctx) { changeSeason(ctx); },

  onState(st) { syncOwners(); syncWear(st?.wolfDens); },

  update(ctx) {
    if (qVersion !== ctx.quality.version) {
      qVersion = ctx.quality.version;
      lod0 = U.uLod0.value = LOD0[ctx.quality.tier] || LOD0.high;
      mesh.castShadow = stakes.castShadow = ctx.quality.tier === 'high';
      const d = mesh.material.defines, v = lite(ctx.quality.tier).FP_LITE;
      if (d.FP_LITE !== v) { d.FP_LITE = v; mesh.material.needsUpdate = true; }
    }
    updateLod(ctx);
    moveOwners(fp.dt);
    syncImar();
    U.uTime.value = fp.now / 1000; U.uWind.value = fp.env.wind;
    U.uRain.value = damp(U.uRain.value, fp.env.wet, 0.4, fp.dt);
    if (fading > 0) {
      fading += fp.dt / FADE_SEC;
      if (fading >= 1) endFade(); else U.uFade.value = fading * fading * (3 - 2 * fading);
    }
    const ys = MEVSIM_YESIL[season] ?? 0, ye = fading > 0 ? MEVSIM_YESIL[onceki] ?? ys : ys;
    U.uYesil.value = ye + (ys - ye) * U.uFade.value;
  },

  dispose() {
    if (!G) return;
    for (const m of [mesh, stakes]) if (m) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); m.customDepthMaterial.dispose(); }
    if (U) for (const k in U) if (U[k].value?.isTexture) U[k].value.dispose();
    G = mesh = stakes = U = texA = ownerTex = wearTex = nodes = aNode = incoming = null;
    fading = 0;
  },
};
