// Komutan yeteneklerinin efekt gölgelendiricileri (docs/YETENEK_SOZLESMESI.md §8). Yöneten: vfx.js.
//
// En çok 4 çizim çağrısı; boş olan hiç çizilmez (nesneler vfx_esya.js'te, ayrı bir çizim):
//   zemin (çatlak, halka, sınır ve hat, iz) · hava (koni, yıldırım, uçuş izi, toz cephesi) · duman (duman, alev, toz, toprak fıskiyesi) · iz (askerlerin savuruşu)
// Hareketi köşe gölgelendiricisi yaştan hesaplar. Zemin ve hava yuvalıdır (move, kill); duman atılıp unutulur.
//
// Ölçüler: en = r (yarıçap ya da yarı en), boy = len || size (m). life sn. k şiddet (yazılmazsa 1).
//   çatlak, iz : heat kor süresi, glow sönme süresi (sn); sonra yanık iz life sonuna kadar kalır
//   sınır, hat : yarılmış toprak. heat 2 + dolma payı (0 yalnız akar, 1 vuruş anı), glow: içinde düşman var (0..1); move ile her kare yazılır
//   ötekiler   : heat parlaklık çarpanı (0 ya da boş = 1)
import * as THREE from '../../vendor/three.module.js';
import { store } from '../store.js';
import { fp } from './state.js';
import { LX, LY } from './coords.js';
import { turn, slicer } from './jobs.js';

const FADE = 0.12;
const GROUND = { crack: 0, ring: 1, teleFriend: 2, teleFoe: 3, laneFriend: 4, laneFoe: 5, sifa: 6, trail: 7 };
const AIR = { sound: 0, sifa: 1, cone: 3, bolt: 4, streak: 5, halo: 6, glint: 7, arc: 8, surge: 9 };
const SMOKE = { smoke: 0, fire: 1, dust: 2, soil: 3 };         // fire ve soil yere basar: dipleri yer çizgisinde durur
const GCOL = [0xff6a1e, 0xffd9a0, 0, 0, 0, 0, 0xffc65a, 0x4a3420], ACOL = [0xffc65a, 0x8fc4ff, 0xffc65a, 0xf2f6ff, 0xa9d4ff, 0xa9d4ff, 0xffc65a, 0xfff0d0, 0xa9d4ff, 0xc4ab84];
const SCOL = [0x5c5751, 0xffffff, 0xa8977c, 0x8a6a48];
const VEIL = 96;                         // perdenin çevre boyunca bölümü (hatta 36 + 12 + 36 + 12)
const SMOKES = 1200, NEAR_MAX = 12;

const RS = new Int32Array([0x3c6ef372]);
function rnd() { let s = RS[0]; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; RS[0] = s; return (s >>> 0) * 2.3283064365386963e-10; }

/** Kademeyle değişen tek #define: sade gölgelendirici (kabartma, ikinci katman, yumuşak yer kesimi yok; duman 32 kare) */
const lite = (tier) => ({ FX_LITE: tier === 'eco' ? 1 : false });

// ---------------------------------------------------------------- ortak gölgelendirici parçaları

const DEAD = '{ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }';
// Sis: sky.js'in değiştirdiği ortak three parçaları. Köşede mvPosition adı şart. haze(): x' = x × geçen + pus
const FOG_F = /* glsl */`
#include <fog_pars_fragment>
vec3 fogged(vec3 c) {
  gl_FragColor = vec4(c, 1.0);
  #include <fog_fragment>
  return gl_FragColor.rgb;
}
vec4 put(vec3 c, float a, vec3 e) { vec3 f0 = fogged(vec3(0.0)), t = fogged(vec3(1.0)) - f0; return vec4((c * t + f0) * a + e * t, a); }`;
const TERRAIN = /* glsl */`
uniform sampler2D uHeight; uniform vec4 uHK;
float terr(vec2 w) { return texture2D(uHeight, (w - uHK.xy) * uHK.zw).r; }`;
// Saat ve gece kısması tek dizide gider: sayı olarak yazılsa her karede kutulanırdı
// uClock: saat, gece kısması, ekran soldurması (post.fade)
const CLOCK = `uniform vec3 uClock;
#define uTime uClock.x
#define uDim uClock.y`;
const HASH = 'float h11(float x) { return fract(sin(x * 91.345) * 4753.5453); }';

const GROUND_V = /* glsl */`
attribute vec4 g0, g1, g2, g3, g4;         // yer+doğum · ömür, yarıçap, boy, tür · yön xz, kor, sönme (sn) · renk+şiddet · tohum, bitiş
${CLOCK}
uniform float uWaterY; uniform vec4 uBr[4];
varying vec3 vP; varying vec2 vWp; varying vec2 vS;          // yerel xz (m), arazinin yüksekliği · dünya xz · diklik payı, zeminden açıklık (köprüden taşan halka)
flat varying vec4 fA, fB, fC, fD;          // yaş, ömür, yarıçap, boy · tür, kor, sönme, tohum · renk+şiddet · kalan süre, dönüş (cos, sin), perde mi (vP: çevre boyu, yükseklik payı)
${TERRAIN}
${HASH}
#include <fog_pars_vertex>
float deck(vec2 w) {                       // köprü tablasının kemeri (ground_data.js onDeck); kenardan biraz taşar, taşanı parçada kesilir
  float y = -1e3;
  for (int i = 0; i < 4; i++) { vec2 d = w - uBr[i].xy; float t = dot(d, uBr[i].zw); if (abs(t) < 2.0 && abs(d.x * uBr[i].w - d.y * uBr[i].z) < 1.5) y = 0.114 + 0.26 * cos(0.924 * t); }
  return y;
}
void main() {
  float age = uTime - g0.w, kind = g1.w, R = g1.y, left = g4.y - uTime;
  if (age < 0.0 || left <= 0.0) ${DEAD}
  bool lane = kind == 4.0 || kind == 5.0 || kind == 7.0;
  vec2 p, w, side = vec2(-g2.y, g2.x); float veil = position.y, rise = 0.0, along = 0.0;
  if (veil > 0.5) {                        // sınırın perdesi: çevre boyunca dik şerit, çizgi uzun otta da sürer; düşmanınki ot boyunu aşar ve içe eğilir
    if (kind != 1.0) ${DEAD}
    rise = position.z * 0.34;
    R *= 1.0 - pow(1.0 - clamp(age / min(g1.x * 0.9, 0.18 + 0.045 * R), 0.0, 1.0), 2.4);      // halkayla birlikte açılır
    float a = position.x * 6.28318 - 3.14159; p = vec2(cos(a), sin(a)) * R; w = g0.xz + p; along = position.x * floor(6.28318 * R / 0.62 + 0.5) * 0.62;
  } else if (lane) {
    p = vec2(position.x * (R + 0.45), mix(-0.25, g1.z + 0.35, position.z * 0.5 + 0.5));
    w = g0.xz + side * p.x + g2.xy * p.y;
  } else { p = position.xz * (kind == 0.0 ? R : R + 0.45); w = g0.xz + p; }
  bool sign = kind > 0.5 && kind < 6.5;    // sınır ve halkalar
  float h = terr(w), y = max(max(h, uWaterY + 0.03), deck(w)), mid = deck(g0.xz), gap = 0.0, far = 0.0;
  if (sign && mid > -1e2) { gap = max(0.0, mid - 0.30 - y); y += gap; far = smoothstep(0.35, 0.75, y - mid); }      // merkezi köprüdeyse halka dereye inmez, tabla yüksekliğinde sürer; yarın tepesine de tırmanmaz
  vec4 mvPosition = viewMatrix * vec4(w.x, y + rise, w.y, 1.0);
  // Göze doğru çekilir (ekrandaki yeri değişmez): zemin ağının altında kalmaz; çatlak ve sınır otun arasından dibine kadar okunur
  float d = length(mvPosition.xyz), lift = kind == 0.0 ? 0.085 : kind == 7.0 ? 0.055 : kind > 1.5 && kind < 5.5 ? 0.078 : 0.055;
  lift *= mix(kind == 0.0 ? 0.85 : 0.4, 1.0, smoothstep(2.0, 9.0, d)); if (veil > 0.5) lift = 0.02;
  gl_Position = projectionMatrix * vec4(mvPosition.xyz * (1.0 - lift - 0.035 / max(d, 0.3)), 1.0);
  #include <fog_vertex>
  vec2 sl = vec2(terr(w + vec2(0.4, 0.0)) - terr(w - vec2(0.4, 0.0)), terr(w + vec2(0.0, 0.4)) - terr(w - vec2(0.0, 0.4))) / 0.8;
  float flat0 = inversesqrt(1.0 + dot(sl, sl));                                                      // komşusuyla farkı ~0,8 m'yi aşan yer çizilmez (dere yarı, kaya duvarı); dağ sırtına da çıkmaz
  vS = vec2(mix((sign ? smoothstep(0.70, 0.82, flat0) : smoothstep(0.50, 0.74, flat0)) * (1.0 - smoothstep(1.6, 2.6, h - terr(g0.xz) - 0.12 * distance(w, g0.xz))), 1.0, step(0.02, gap)) * (1.0 - far), gap);
  float turn = g4.x * 6.2832;
  vP = veil > 0.5 ? vec3(along, position.z, h) : vec3(p, h); vWp = w;
  fA = vec4(age, g1.x, R, g1.z); fB = vec4(kind, g2.z, g2.w, g4.x); fC = g3; fD = vec4(left, cos(turn), sin(turn), veil);
}`;

const GROUND_F = /* glsl */`
uniform sampler2D uCrack, uNoise; ${CLOCK}
uniform float uIce, uWaterY; uniform vec4 uBr[4]; uniform vec3 uAmb, uSunC, uSunDir;
varying vec3 vP; varying vec2 vWp; varying vec2 vS;
flat varying vec4 fA, fB, fC, fD;
${FOG_F}
float line(float d, float hw, float fw) { hw = max(hw, fw * 0.75); return 1.0 - smoothstep(hw - fw * 0.5, hw + fw * 0.5, abs(d)); }
vec3 ember(float t, vec3 tint) { return mix(tint * 1.5, tint * 3.0 + sqrt(tint) * 1.7, t * t) * t; }     // kor: koyu renk → akkor; tonu korur, beyaza kaçmaz
void main() {
  float age = fA.x, life = fA.y, R = fA.z, L = fA.w, kind = fB.x, k = fC.a, left = fD.x;
  vec2 p = vP.xy; float r = length(p), fr = max(fwidth(r), 1e-4), fx = max(fwidth(p.x), 1e-4), fy = max(fwidth(p.y), 1e-4);
  // Türevler dallanmadan önce alınır
  mat2 M = mat2(fD.y, fD.z, -fD.z, fD.y);
  vec2 uv = M * p / (2.0 * R) + 0.5, ux = dFdx(uv), uy = dFdy(uv), nx = dFdx(vWp), ny = dFdy(vWp);
  vec4 n = textureGrad(uNoise, vWp * 0.23, nx * 0.23, ny * 0.23);
  float dry = 1.0, steep = vS.x, bed = 1.0 - smoothstep(0.08, 0.25, vS.y);      // yürünmeyen yerde (su, dere yarı, kaya duvarı) çizilmez
  if (vP.z < uWaterY + 0.65) {
    dry = max(uIce * step(vP.z, uWaterY + 0.03), smoothstep(uWaterY + 0.25, uWaterY + 0.50, vP.z) * steep);
    for (int i = 0; i < 4; i++) { vec2 d = vWp - uBr[i].xy; if (abs(dot(d, uBr[i].zw)) < 1.75 && abs(d.x * uBr[i].w - d.y * uBr[i].z) < 0.9) dry = 1.0; }
  } else dry = steep;
  if (vS.y > 0.02) dry = steep;                                             // boşluğun üstünde yalnız çizgi ve perde sürer, dolgu (bed) çizilmez
  vec3 c = vec3(0.0), e = vec3(0.0), light = uAmb + uSunC * (0.25 + 0.75 * uSunDir.y); float a = 0.0;

  if (fD.w > 0.5) {                                                         // ---- perde: halkanın alçak ince ışığı
    float v = p.y, near = smoothstep(0.35, 1.2, length(vec3(vWp.x, vP.z + 0.3, vWp.y) - cameraPosition)), s = (1.0 - v) * (1.0 - v);
    float q = clamp(age / min(life * 0.9, 0.18 + 0.045 * R), 0.0, 1.0), stay = step(1.5, life);
    float f = mix(pow(1.0 - clamp(age / life, 0.0, 1.0), 1.25) * 1.5, smoothstep(0.0, 0.5, left) * 0.42, stay * smoothstep(0.7, 1.0, q));
    float torn = smoothstep(0.25, 0.75, textureLod(uNoise, vec2(p.x * 0.11, uTime * 0.05), 0.0).g), b = (exp(-v * 5.0) * 0.55 + s * 0.22) * (0.15 + 1.1 * torn) * smoothstep(1.0, 0.8, v) * f * near * k;
    a = clamp(b * mix(0.22, 0.75, stay), 0.0, 0.8); c = fC.rgb * 0.30; e = fC.rgb * b * mix(0.55, 0.95, stay) * fB.y * uDim;      // geçip giden halkada yalnız hafif bir parıltı

  } else if (kind == 0.0) {                                                 // ---- çatlak
    if (r > R) discard;
    float run = 0.06 + 0.022 * R, front = age / run * 1.15;
    vec4 t = textureGrad(uCrack, uv, ux, uy);
    float open = smoothstep(t.g - 0.06, t.g + 0.10, front), d = t.r;
    #ifndef FX_LITE
      if (R > 4.5) { vec2 u2 = vec2(uv.y, 1.0 - uv.x); vec4 s = textureGrad(uCrack, u2, vec2(ux.y, -ux.x), vec2(uy.y, -uy.x)); d = max(d, s.r * 0.75); t.b = max(t.b, s.b * 0.8); }   // büyük alanda dallar seyrek kalmasın
      float o = 1.2 / 512.0;                                                 // kabartma: derinliğin güneşe bakan yanı aydınlanır
      vec2 g = vec2(textureGrad(uCrack, uv + vec2(o, 0.0), ux, uy).r, textureGrad(uCrack, uv + vec2(0.0, o), ux, uy).r) - t.r;
      float rel = clamp(dot(g, M * uSunDir.xz) * 2.6, -1.0, 1.0) * open * exp(-0.09 * length(vWp - cameraPosition.xz));
    #else
      float rel = 0.0;
    #endif
    float halo = textureLod(uCrack, uv, 4.5).r * open;
    float hot = age < fB.y ? 1.0 : pow(clamp(1.0 - (age - fB.y) / max(fB.z, 0.01), 0.0, 1.0), 1.7);
    hot = max(hot, 0.04 + 0.15 * (1.0 - uDim));                              // közü tümden sönmez: gece izi bununla okunur
    float keep = min(1.0, left / min(life * 0.3, 2.5)), rim = 1.0 - smoothstep(0.80, 1.0, r / R);
    d *= open;
    float burn = clamp(t.b * 2.3 - 0.06 + (n.r - 0.5) * 1.1 * t.b, 0.0, 1.0) * smoothstep(0.0, 0.5, front - r / R + 0.25) * 0.86;
    burn = max(burn, smoothstep(0.95, 0.25, r / R + (n.r - 0.5) * 0.7) * smoothstep(0.0, 0.5, front - r / R + 0.25) * 0.55);      // kavruk toprak
    float pit = smoothstep(0.06, 0.42, d);
    a = max(burn, pit * 0.94) * keep * rim;
    c = mix(vec3(0.050, 0.040, 0.032) * (0.7 + 0.6 * n.g), vec3(0.012, 0.010, 0.009), pit) * light;
    c += max(rel, 0.0) * vec3(0.085, 0.07, 0.052) * light; a = clamp(a + abs(rel) * 0.35 * keep, 0.0, 0.97);
    float live = 0.72 + 0.55 * textureGrad(uNoise, vWp * 0.4 + vec2(uTime * 0.05, -uTime * 0.03), nx * 0.4, ny * 0.4).r;
    float lead = exp(-abs(front - t.g) * 9.0) * step(age, run * 1.6);         // koşan uç en parlak
    e = ember(clamp(d * d * (0.30 + 0.70 * hot) * live + lead * d * 0.5, 0.0, 1.2), fC.rgb) * hot * (1.0 + lead * 0.6);
    e += fC.rgb * halo * hot * (0.55 + 0.9 * lead) * live;
    e *= keep * rim * k; a *= min(k, 1.0);

  } else if (kind == 1.0) {                                                 // ---- halka: açılır; uzun ömürlüyse yerde durup soluk alır
    float grow = min(life * 0.9, 0.18 + 0.045 * R), q = clamp(age / grow, 0.0, 1.0), rr = R * (1.0 - pow(1.0 - q, 2.4));
    float stay = step(1.5, life), fade = mix(pow(1.0 - clamp(age / life, 0.0, 1.0), 1.25), smoothstep(0.0, 0.5, left) * (0.42 + 0.08 * sin(uTime * 3.0)), stay * smoothstep(0.7, 1.0, q));
    float d = r - rr + (n.r - 0.5) * (0.22 + 0.035 * R), w = mix(0.05 + 0.030 * R, 0.05, q) * (1.0 - 0.45 * stay * q), torn = smoothstep(0.30, 0.72, n.g * 0.65 + n.a * 0.35);
    float wisp = 0.30 + 1.3 * n.r * torn, core = line(d, w * 0.5, fr) * torn, body = (d < 0.0 ? exp(d / (0.10 + 0.13 * R)) : exp(-d / (0.03 + 0.4 * w))) * bed;
    e = fC.rgb * (core * 0.55 + body * body * 0.20 * wisp) * fade * k * fB.y * uDim;
    a = clamp((core * 0.22 + body * 0.46 * wisp) * fade * k, 0.0, 0.7); c = mix(vec3(0.20, 0.16, 0.11), fC.rgb, 0.22) * light;      // savrulan toprağın kendi rengi

  } else if (kind == 6.0) {                                                 // ---- şifa: ışığın çıktığı toprak. Kıyısı dağınık, yarıklarından altın sızar
    vec4 n2 = textureGrad(uNoise, vWp * 0.61 + 0.37, nx * 0.61, ny * 0.61); float q = r / R + (n.r - 0.5) * 0.95 + (n2.g - 0.5) * 0.45, ic = 1.0 - smoothstep(0.30, 0.95, q), pix = length(nx) + length(ny);
    float b2 = textureGrad(uNoise, vWp * 0.55 + vec2(n.r, n2.r) * 0.16, nx * 0.55, ny * 0.55).b, damar = (1.0 - smoothstep(0.02, 0.10 + min(0.4, pix * 2.0), b2)) * smoothstep(0.40, 0.62, n2.g * 0.6 + n.g * 0.4);
    float nef = 0.80 + 0.20 * sin(uTime * 2.4 + fB.w * 20.0), sol = smoothstep(0.0, 0.35, age) * smoothstep(0.0, 0.35, left) * k * bed;
    a = clamp(ic * (0.12 + 0.42 * smoothstep(0.38, 0.65, n2.r)), 0.0, 0.60) * sol; c = mix(vec3(0.150, 0.095, 0.045), vec3(0.32, 0.20, 0.075), n2.g) * light;
    e = (vec3(1.0, 0.40, 0.055) * (0.05 + 0.26 * n2.g) * ic * ic + vec3(1.0, 0.56, 0.13) * damar * ic * 0.95) * nef * sol * uDim;

  } else if (kind < 5.5) {                                                  // ---- sınır ve hat: kenarında kabarmış toprak sırtı, içinde kor damarlı kırık zemin
    bool foe = kind == 3.0 || kind == 5.0, lane = kind == 4.0 || kind == 5.0; float dol = fB.y - 2.0, var_ = fB.z, d, along, q0;
    vec4 n2 = textureGrad(uNoise, vWp * 0.61 + 0.37, nx * 0.61, ny * 0.61);
    if (lane) { d = max(abs(p.x) - R, -p.y); along = p.y; q0 = p.y / max(L, 0.1); } else { d = r - R; along = r; q0 = r / R; }
    float uca = lane ? smoothstep(L + 0.35, L - 0.7, p.y) * smoothstep(-0.2, 0.9, p.y) : 1.0, wob = (n.r - 0.5) * 0.42 + (n2.g - 0.5) * 0.20, db = d + (lane ? 0.02 : 0.10) + wob;
    float sirt = exp(-db * db * (lane ? 34.0 : 17.0)) * (lane ? smoothstep(-0.1, 0.4, p.y) : 1.0), ic = 1.0 - smoothstep(-0.12, 0.10, db);
    // Kırık toprağın kabartması: sırt ve kesekler; güneşe bakan yanı aydınlanır
    float H = sirt * (0.55 + 0.75 * n2.r) + (n2.g * 0.5 + n.g * 0.5) * 0.42 * max(ic, sirt), dt0 = nx.x * ny.y - nx.y * ny.x; vec2 g = vec2(dFdx(H), dFdy(H)), gw = abs(dt0) > 1e-10 ? vec2(g.x * ny.y - g.y * nx.y, g.y * nx.x - g.x * ny.x) / dt0 : vec2(0.0);
    float rel = clamp(-dot(gw, uSunDir.xz) * 0.30, -0.75, 1.1) * exp(-0.05 * length(vWp - cameraPosition.xz));
    // Yarıklar: hücre kenarları bükülür, yer yer kapanır; hatta boyuna, çemberde her yana. Geniş ana yarık + yanında kılcal çatlak
    vec2 egri = vec2(n.r - 0.5, n2.r - 0.5) * 0.15, q1 = lane ? vec2(p.x * 0.24 + 0.31, p.y * 0.085) : vWp * 0.155, q2 = lane ? vec2(p.x * 0.62, p.y * 0.30) : vWp * 0.46;
    float pix = length(nx) + length(ny), b1 = textureGrad(uNoise, q1 + egri, nx * 0.17, ny * 0.17).b, b2 = textureGrad(uNoise, q2 + egri * 1.7, nx * 0.46, ny * 0.46).b;
    float acik = smoothstep(0.26, 0.58, n.r * 0.55 + n2.g * 0.45), damar = (1.0 - smoothstep(0.02 + 0.05 * dol, 0.10 + 0.05 * dol + min(0.5, pix * 1.2), b1)) * acik, hale = exp(-b1 * 7.0) * acik;
    float damar2 = (1.0 - smoothstep(0.02, 0.11 + min(0.5, pix * 3.0), b2)) * smoothstep(0.50, 0.78, n2.g * 0.45 + n.r * 0.35 + hale * 0.5);
    float akis = lane ? pow(0.5 + 0.5 * sin(6.28318 * (p.y * 0.19 - uTime * 1.15) + (n.r - 0.5) * 2.0), 3.0) : pow(0.5 + 0.5 * sin(6.28318 * (r * 0.30 - uTime * 0.7) + (n.r - 0.5) * 2.5), 2.0);      // kor hedefe (hatta) ya da sınıra (çemberde) akar
    float ilk = foe ? 0.60 : 0.38, yan = max(ic, sirt * 0.8) * (ilk + 0.75 * akis * (0.6 + 0.4 * var_) + 0.65 * dol), isi = (damar * 0.95 + damar2 * 0.42 + hale * hale * 0.16) * yan;
    float kenar = exp(-pow((db + 0.10) * (lane ? 9.0 : 6.5), 2.0)) * (0.30 + 0.70 * smoothstep(0.35, 0.65, n2.r)) * (foe ? 0.75 : 0.42) * (1.0 + 0.6 * dol + 0.35 * var_);      // sırtın dibinden sızan kor: sınırı uzaktan okutur
    float on = dol > 0.004 ? exp(-pow((q0 - dol + (n.r - 0.5) * 0.08) * (lane ? L : R) * 2.2, 2.0)) * ic : 0.0, show = k * uca * bed;
    vec3 topr = mix(vec3(0.135, 0.098, 0.062), vec3(0.052, 0.038, 0.026), clamp(ic * (0.35 + 0.5 * n.r) + damar * 0.9 + damar2 * 0.4 - sirt * 0.35, 0.0, 1.0)) * (0.72 + 0.62 * n2.g);
    a = clamp(max(sirt * 1.15, ic * (0.52 + 0.36 * smoothstep(0.30, 0.62, n.g * 0.5 + n2.r * 0.5))), 0.0, 0.95) * show;
    c = topr * light * max(0.25, 1.0 + rel);
    vec3 kr = foe ? vec3(1.0, 0.055, 0.008) : vec3(1.0, 0.235, 0.022), kp = foe ? vec3(1.0, 0.30, 0.06) : vec3(1.0, 0.56, 0.13);
    float t = clamp(isi + kenar + on * 1.1, 0.0, 1.7); e = (kr * t * 0.80 + kp * t * t * 0.34) * show * uDim * (0.85 + 0.15 * sin(uTime * 7.0 + vWp.x * 3.0));

  } else {                                                                  // ---- sürtünme izi: iki yarık, arası sıyrık toprak
    float u = p.x / R, v = p.y, ends = smoothstep(-0.1, 0.5, v) * smoothstep(L + 0.1, L - 0.6, v) * smoothstep(0.0, 1.6, age * 27.0 - v + 1.0), wob = (n.r - 0.5) * 0.5;
    float g1 = 1.0 - smoothstep(0.10, 0.34, abs(abs(u + wob * 0.4) - 0.55)), scr = textureGrad(uNoise, vec2(p.x * 1.9, p.y * 0.34) + fB.w, vec2(dFdx(p.x) * 1.9, dFdx(p.y) * 0.34), vec2(dFdy(p.x) * 1.9, dFdy(p.y) * 0.34)).g;      // iz atla birlikte ilerler
    float body = (1.0 - smoothstep(0.55, 1.0, abs(u) + wob * 0.6)), keep = min(1.0, left / min(life * 0.35, 2.5));
    float gr = g1 * smoothstep(0.25, 0.6, scr + 0.15);
    a = clamp(body * smoothstep(0.35, 0.75, scr) * 0.60 + gr * 0.75, 0.0, 0.88) * ends * keep * min(k, 1.0);
    c = fC.rgb * mix(0.85, 0.30, gr) * light;
    float hot = fB.y <= 0.0 ? 0.0 : age < fB.y ? 1.0 : pow(clamp(1.0 - (age - fB.y) / max(fB.z, 0.01), 0.0, 1.0), 1.7);
    e = ember(gr * scr, vec3(1.0, 0.20, 0.02)) * hot * ends * k;
  }
  a *= dry; e *= dry;
  if (uClock.z > 0.0) { float l = dot(e, vec3(0.2126, 0.7152, 0.0722)); e = max(e - l * (0.8 + 1.7 * (1.0 - uDim)) * uClock.z, 0.0) * (1.0 + 1.1 * uClock.z) / (1.0 + 0.8 * uClock.z * l); }      // dünya solarken kor solmaz: alacağı doygunluk baştan verilir, en parlak yer beyaza kaçmasın diye bastırılır; gece gözü rengi ayrıca soldurur
  if (a < 0.004 && dot(e, e) < 1e-5) discard;
  gl_FragColor = put(c, a, e);
}`;

const STRIPS = 14, SEGS = 40;
const AIR_V = /* glsl */`
attribute vec4 a0, a1, a2, a3, a4;         // yer+doğum · ömür, yarıçap, boy, tür · yön+parlaklık · renk+şiddet · tohum, bitiş, darbe anı, darbe gücü
${CLOCK}
varying vec4 vUv; varying vec3 vN, vW;     // yüzeyde u, v · şerit parlaklığı, şerit no
flat varying vec4 fA, fB, fC;              // yaş, ömür oranı, kalan, tohum · tür, yarıçap, boy, darbe · renk × şiddet, parlaklık
${TERRAIN}
${HASH}
#include <fog_pars_vertex>
float zn(float x) { float i = floor(x); return mix(h11(i), h11(i + 1.0), fract(x)) - 0.5; }     // doğrusal: yıldırım köşeli kırılır
vec3 zig(float t, float s) {               // t: 0 tepe, 1 yer
  float e = min(1.0, (1.0 - t) * 5.0);
  return vec3(zn(t * 5.0 + s) + 0.42 * zn(t * 14.0 + s * 3.1) + 0.18 * zn(t * 33.0 + s * 5.7), 0.0, zn(t * 5.0 + s + 41.0) + 0.42 * zn(t * 14.0 + s * 3.1 + 17.0) + 0.18 * zn(t * 33.0 + s + 9.0)) * e;
}
vec3 wide(vec3 p, vec3 dir, float w) { vec3 s = cross(dir, p - cameraPosition); return p + s / max(length(s), 1e-3) * w * (position.y * 2.0 - 1.0); }
void main() {
  float age = uTime - a0.w, left = a4.y - uTime, kind = a1.w, R = a1.y, L = a1.z, u = position.x, sd = position.y, st = position.z, s = a4.x * 50.0;
  if (age < 0.0 || left <= 0.0) ${DEAD}
  float k = clamp(age / a1.x, 0.0, 1.0), v = (st + sd) / ${STRIPS.toFixed(1)}, br = 1.0;
  vec3 p, n = vec3(0.0, 1.0, 0.0), D = a2.xyz, S = normalize(vec3(-D.z, 0.0, D.x) + vec3(1e-5, 0.0, 0.0));
  if (kind == 0.0) {                       // ses kubbesi
    float th = u * 6.28318, el = (v * 1.06 - 0.06) * 1.5708, q = 1.0 - pow(1.0 - k, 2.2);
    n = vec3(cos(el) * cos(th), sin(el), cos(el) * sin(th));
    float w = zn(u * 13.0 + s) * (1.0 - u) + zn(u * 13.0 + s - 13.0) * u, w2 = zn(u * 37.0 + s) * (1.0 - u) + zn(u * 37.0 + s - 37.0) * u;      // basınç her yöne eşit yayılmaz; dikişte iki uç birleşir
    p = a0.xyz + n * R * max(q, 0.03) * vec3(1.0, 0.72, 1.0) * (1.0 + (0.34 * w + 0.13 * w2) * (0.4 + 0.6 * v));
    if (v < 0.2) p.y = min(p.y, mix(terr(p.xz), p.y, v * 5.0) + 0.02);                       // eteği yamaca değer
  } else if (kind == 3.0) {                // rüzgâr konisi: tepesi önde
    float th = u * 6.28318, rr = R * pow(v, 0.62) * (1.0 + 0.06 * sin(th * 5.0 + age * 40.0)); vec3 U = cross(S, D);
    n = normalize(S * cos(th) + U * sin(th) + D * 0.35);
    p = a0.xyz + D * (0.3 - v * L) + (S * cos(th) + U * sin(th)) * rr;
  } else if (kind == 4.0) {                // yıldırım: 0 hale, 1 gövde, 2-7 dal
    if (st > 7.0) ${DEAD}
    float f = floor(uTime * 24.0), z = s + f * 7.31, amp = L * 0.085, t = u; vec3 q0, q1;
    if (st < 1.5) { q0 = zig(t, z) * amp; q1 = zig(t + 0.02, z) * amp; q0.y = (1.0 - t) * L; q1.y = (0.98 - t) * L; br = st < 0.5 ? 0.0 : 1.0; }
    else {
      float t0 = 0.12 + 0.13 * (st - 2.0) + 0.08 * h11(z + st), ln = (0.20 + 0.20 * h11(z + st * 3.0)) * (1.0 - 0.4 * t0), an = h11(z + st * 7.0) * 6.283, z2 = z + st * 13.0;
      vec3 o = vec3(cos(an), 0.0, sin(an)); vec3 b0 = zig(t0, z) * amp; b0.y = (1.0 - t0) * L;
      q0 = b0 + (o * 0.75 - vec3(0.0, 0.8, 0.0)) * t * ln * L + (vec3(zn(t * 6.0 + z2), zn(t * 7.0 + z2 + 5.0), zn(t * 6.0 + z2 + 9.0)) - vec3(zn(z2), zn(z2 + 5.0), zn(z2 + 9.0))) * amp * 0.9 * t;
      float tt = t + 0.02; q1 = b0 + (o * 0.75 - vec3(0.0, 0.8, 0.0)) * tt * ln * L + (vec3(zn(tt * 6.0 + z2), zn(tt * 7.0 + z2 + 5.0), zn(tt * 6.0 + z2 + 9.0)) - vec3(zn(z2), zn(z2 + 5.0), zn(z2 + 9.0))) * amp * 0.9 * tt;
      br = 2.0;
    }
    p = wide(a0.xyz + q0, st < 0.5 ? vec3(0.0, -1.0, 0.0) : normalize(q1 - q0), R * (st < 0.5 ? 2.2 : st < 1.5 ? 0.24 : 0.13 * (1.0 + 0.5 * step(0.6, R)) * (1.0 - 0.7 * t)));
  } else if (kind == 1.0) {                // şifa: askerin ardında yerden yükselen altın ışık (kuşbakışındaki koruma.js SIFA'nın karşılığı)
    if (st > 0.5) ${DEAD}
    p = a0.xyz + vec3(0.0, u * L, 0.0); p = wide(p, vec3(0.0, 1.0, 0.0), R);
  } else if (kind == 6.0) {                // askerin ARDINDA duran ışık: önündeki gövde örter, geriye kenar ışığı kalır
    if (st > 0.5) ${DEAD}
    p = a0.xyz + vec3(0.0, u * L, 0.0); p = wide(p, vec3(0.0, 1.0, 0.0), R);
  } else if (kind == 7.0) {                // çeliğin dört kollu parıltısı, göze dönük
    if (st > 0.5) ${DEAD}
    float g = R * (0.35 + 0.65 * sin(min(1.0, k * 1.6) * 1.9));
    p = a0.xyz + (vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * (u * 2.0 - 1.0) + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * (sd * 2.0 - 1.0)) * g;
  } else if (kind == 8.0) {                // yerde koşan elektrik kolları: her şerit bir kol, saniyede 20 kez yön değiştirir
    float f = floor(uTime * 20.0 + st * 0.37), z = s + f * 5.13 + st * 17.0, an = (st + 0.7 * h11(st + s)) / ${STRIPS.toFixed(1)} * 6.28318 + zn(f * 1.7 + st * 9.0) * 0.35, ln = R * (0.45 + 0.65 * h11(st * 3.1 + s)) * min(1.0, 0.25 + age / 0.14);
    vec3 A = vec3(cos(an), 0.0, sin(an)), B = vec3(-A.z, 0.0, A.x); float tt = u + 0.025;
    vec2 j0 = vec2(zn(u * 6.0 + z) + 0.7 * zn(u * 17.0 + z), zn(u * 9.0 + z + 31.0)) * min(1.0, u * 6.0), j1 = vec2(zn(tt * 6.0 + z) + 0.7 * zn(tt * 17.0 + z), zn(tt * 9.0 + z + 31.0)) * min(1.0, tt * 6.0);
    vec3 q0 = a0.xyz + A * u * ln + B * j0.x * ln * 0.42, q1 = a0.xyz + A * tt * ln + B * j1.x * ln * 0.42;
    q0.y = terr(q0.xz) + 0.10 + max(0.0, j0.y) * L; q1.y = terr(q1.xz) + 0.10 + max(0.0, j1.y) * L;      // yerden yer yer sıçrar
    br = step(0.45, h11(f * 3.7 + st * 11.0)); p = wide(q0, normalize(q1 - q0 + vec3(1e-4)), 0.13 * (1.0 - 0.6 * u) * clamp(distance(q0, cameraPosition) / 9.0, 0.30, 1.0));
  } else if (kind == 9.0) {                // koşan toz cephesi: yerden kalkan alçak duvar, tepesi öne devrilir
    float th = u * 6.28318, w = zn(u * 9.0 + s) * (1.0 - u) + zn(u * 9.0 + s - 9.0) * u, w2 = zn(u * 19.0 + s) * (1.0 - u) + zn(u * 19.0 + s - 19.0) * u;      // 40 dilimin taşıyacağı sıklık: tepesi tarak gibi dişlenmesin
    float q = 1.0 - (1.0 - k) * (1.0 - k), rr = R * max(q, 0.05) * (1.0 + 0.10 * w) + 0.30 * w2 - 0.55 * (1.0 - v) * (1.0 - v) + 0.45 * v * v;
    n = vec3(cos(th), 0.55 * v, sin(th)); p = a0.xyz + vec3(cos(th), 0.0, sin(th)) * rr;
    p.y = terr(p.xz) - 0.06 + v * L * (0.95 + 0.62 * w + 0.45 * w2) * smoothstep(0.0, 0.14, k);
  } else {                                 // uçuş izi: 0 hale, 1 öz, 2-5 burulan yel
    if (st > 5.0) ${DEAD}
    float w = R * (st < 0.5 ? 2.6 : st < 1.5 ? 0.5 : 0.38), a = u * L * 1.3 + st * 1.5708 + s, o = st < 1.5 ? 0.0 : R * (0.8 + 3.0 * k);
    vec3 U = cross(S, D); br = min(st, 2.0);
    p = wide(a0.xyz + D * u * L + (S * cos(a) + U * sin(a)) * o, D, w * (1.0 + 1.6 * k));
  }
  vec4 mvPosition = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
  vUv = vec4(u, (kind > 3.5 && kind < 8.5) || kind == 1.0 ? sd : v, br, st); vN = n; vW = p;
  fA = vec4(age, k, left, a4.x); fB = vec4(kind, R, L, 0.0); fC = vec4(a3.rgb * a3.a, a2.w);
}`;

const AIR_F = /* glsl */`
${CLOCK}
uniform sampler2D uNoise; uniform vec3 uAmb, uSunC, uSunDir;
varying vec4 vUv; varying vec3 vN, vW;
flat varying vec4 fA, fB, fC;
${HASH}
${FOG_F}
void main() {
  float kind = fB.x, age = fA.x, k = fA.y, u = vUv.x, v = vUv.y, x = v * 2.0 - 1.0, night = clamp((1.0 - uDim) / 0.42, 0.0, 1.0), sd = fA.w; vec3 V = cameraPosition - vW, col = fC.rgb; float dist = length(V); V /= max(dist, 1e-3);
  u = clamp(u, 0.0, 1.0); v = clamp(v, 0.0, 1.0);                                              // çoklu örneklemede kenar dışına taşan değer NaN üretmesin
  vec2 q = kind == 0.0 ? vec2(u * 7.0 + sd * 3.0, v * 1.5 - age * 0.55) : kind == 3.0 ? vec2(u * 3.0, v * 0.35 - age * 2.6) : kind == 6.0 ? vec2(x * 0.35 + sd * 5.0, u * 0.7 - age * 1.1) : vec2(u * fB.z * 0.16, x * 0.12 + sd * 7.0 + vUv.w * 0.3);
  vec4 n = texture2D(uNoise, q);
  float fres = clamp(1.0 - abs(dot(normalize(vN), V)), 0.0, 1.0), b = 0.0, cover = 0.0, near = smoothstep(0.30, 1.30, dist), cov = 0.0;
  vec3 mat = vec3(0.0), light = uAmb + uSunC * (0.30 + 0.45 * max(uSunDir.y, 0.0));                  // mat, cov: ışığı yansıtan madde (buğu, toz, çelik) ve örtmesi
  if (kind == 0.0) {                       // basınç dalgası: yırtık buğu ve toz; yalnız dar açıyla bakılan yerde yoğunlaşır, göğe tırmanmaz
    vec4 n2 = texture2D(uNoise, q * 2.7 + vec2(0.31, age * 0.4));
    float wide = smoothstep(3.0, 7.0, fB.y), low = exp(-v * mix(2.4, 9.0, wide)), torn = smoothstep(0.42, 0.86, n.r * 0.60 + n2.g * 0.40 + 0.16 * low);
    float d = (mix(0.24, 0.62, wide) + mix(0.55, 1.25, wide) * fres * fres) * torn * low * pow(1.0 - k, 1.5) * smoothstep(0.0, 0.10, k);
    cov = clamp(d * 0.62 * min(length(col), 1.6), 0.0, 0.60); mat = mix(vec3(0.62, 0.60, 0.56), vec3(0.36, 0.29, 0.20), clamp(low * low * 0.8, 0.0, 1.0)) * light;
    b = d * 0.10 * uDim; near = smoothstep(0.6, 2.6, dist);
  } else if (kind == 1.0) {                // kıvrılan altın ışık dilleri ve aralarından yükselen kor taneleri
    float h = u * fB.z, X = x * fB.y, t = uTime + sd * 40.0, w1 = texture2D(uNoise, vec2(X * 0.30 + sd * 3.0, h * 0.22 - t * 0.16)).r - 0.5;
    float kx = X + 0.05 * sin(h * 1.6 - t * 0.9) * u + w1 * 0.12, dil = texture2D(uNoise, vec2(kx * 0.72 + sd * 7.0, h * 0.075 - t * 0.10)).r * 0.66 + texture2D(uNoise, vec2(kx * 1.9 - sd * 5.0, h * 0.15 - t * 0.17)).g * 0.34;      // uzun, ağır ağır kıvrılan ışık huzmeleri: alev değil
    float g = max(0.0, 1.0 - x * x), f = (0.42 + 0.72 * smoothstep(0.30, 0.78, dil)) * g * sqrt(g) * smoothstep(0.0, 0.07, u) * (1.0 - u) * (1.0 - u) * (1.0 - 0.35 * u);
    vec3 is = mix(vec3(0.95, 0.40, 0.070), vec3(1.0, 0.62, 0.21), smoothstep(0.10, 0.80, f)) * f * 1.45;
    for (int i = 0; i < 7; i++) {
      float r0 = h11(float(i) * 1.7 + sd * 9.0), r1 = h11(float(i) * 3.1 + sd * 17.0), y = t * (0.20 + 0.13 * r0) + r1, ph = fract(y), r2 = h11(floor(y) * 5.3 + float(i));
      vec2 d = vec2(X - (r2 - 0.5) * 1.75 * fB.y - 0.09 * sin(ph * 8.0 + r1 * 6.0), (h - ph * fB.z * 0.96) * 0.72) / ((0.012 + 0.012 * r1) * (0.8 + 0.2 * fB.y));
      float q2 = dot(d, d), can = sin(ph * 3.1416);
      is += (vec3(1.0, 0.62, 0.20) * exp(-q2 * 0.9) * 2.4 + vec3(1.0, 0.36, 0.06) * exp(-sqrt(q2) * 0.62) * 0.55) * can;
    }
    b = max(is.r, 0.001); col *= is / b; b *= smoothstep(0.0, 0.30, age) * smoothstep(0.0, 0.30, fA.z) * mix(1.0, 0.62, night); cover = 0.42; near = smoothstep(1.2, 2.6, dist);
  } else if (kind == 3.0) {                // yarmanın önünde yığılan hava ve toz; kendi gözümüzün dibinde görünmez
    float str = smoothstep(0.45, 0.85, n.g * 0.55 + n.r * 0.5);
    cov = str * (1.0 - v) * (0.25 + 0.75 * fres) * smoothstep(0.0, 0.05, age) * smoothstep(0.0, 0.15, fA.z) * smoothstep(0.02, 0.25, v) * 0.55 * min(length(col), 1.0); mat = vec3(0.42, 0.36, 0.27) * light; near = smoothstep(2.6, 6.0, dist);
  } else if (kind == 4.0) {
    float f = floor(uTime * 24.0), fl = 0.55 + 0.75 * fract(sin(f * 12.9898 + sd * 78.0) * 43758.5), fall = age < 0.045 ? step(u, age / 0.045) : 1.0, env = pow(1.0 - k, fB.y > 0.6 ? 0.45 : 0.8) * fl * fall;
    float g = max(0.0, 1.0 - x * x);
    if (vUv.z < 0.5) b = g * g * g * 0.24; else if (fB.y > 0.6) { float g4 = g * g * g * g; b = (g4 * g4 * 9.0 + g4 * 1.1 + g * 0.35) * (vUv.z < 1.5 ? 1.0 : 0.75 * (1.0 - u)); col = mix(col, vec3(1.0), g4 * 0.6); }      // iri yıldırım: ince ak öz, çevresi mavi
    else if (vUv.z < 1.5) { b = g * g * 6.0; col = mix(col, vec3(1.0), g * 0.55); } else b = g * 2.8 * (1.0 - u);
    b *= env * mix(0.72, 1.0, (uDim - 0.58) / 0.42) * (vUv.z < 0.5 ? smoothstep(0.0, 0.12, u) * smoothstep(1.0, 0.90, u) : 1.0); cover = vUv.z < 0.5 ? 0.0 : 0.10;
  } else if (kind == 6.0) {                // kenar ışığı: ortası dolu, kıyısı yukarı yalayan ışık
    float g = max(0.0, 1.0 - x * x), lick = smoothstep(0.25, 0.85, n.r * 0.6 + n.g * 0.4 + 0.25 * g);
    b = g * g * smoothstep(0.0, 0.16, u) * pow(max(0.0, 1.0 - u), 0.8) * (0.35 + 1.1 * lick) * mix(0.75, 1.0, night) * smoothstep(0.0, 0.10, k) * pow(1.0 - k, 1.4) * mix(1.0, 0.62, night); cover = 0.30; near = smoothstep(1.2, 2.4, dist);
  } else if (kind == 7.0) {
    vec2 g = vec2(u * 2.0 - 1.0, x); float r = length(g), arm = exp(-abs(g.x) * 60.0) * exp(-abs(g.y) * 4.6) + exp(-abs(g.y) * 60.0) * exp(-abs(g.x) * 4.6);
    b = (exp(-r * 22.0) * 3.4 + arm * 1.9 + exp(-r * 7.0) * 0.10) * max(0.0, 1.0 - r * r) * pow(1.0 - k, 1.2) * smoothstep(0.0, 0.12, k) * mix(1.0, 0.70, night); col = mix(col, vec3(1.0), exp(-r * 9.0) * 0.7); cover = 0.25; near = smoothstep(0.18, 0.45, dist);
  } else if (kind == 8.0) {
    float g = max(0.0, 1.0 - x * x), core = smoothstep(0.93, 0.995, g);
    b = (core * 3.6 + g * g * g * g * 0.50) * vUv.z * pow(1.0 - k, 1.3) * smoothstep(1.0, 0.55, u) * mix(1.0, 0.72, night); col = mix(col, vec3(1.0), core * 0.5); cover = 0.14; near = smoothstep(1.2, 4.5, dist);
  } else if (kind == 9.0) {
    // Yerden kopan toz: dibi dolu, tepesi lif lif; arkadan vuran güneş ya da ay tepesini yakar, geçen dalganın ılık ışığı içinde söner
    // Doku çember düzleminde okunur (yarıçap + yükseklik): dikişi yoktur ve halka küçükken enine sıkışıp dikey tel tel görünmez
    vec2 yon = normalize(vN.xz + 1e-5); float rr = fB.y * (1.0 - (1.0 - k) * (1.0 - k)), h = v * fB.z - age * 1.3, gec = smoothstep(0.42, 0.85, rr / fB.y), ra = fB.y * 0.42;
    vec4 na = texture2D(uNoise, yon * (ra + h) * 0.24 + sd), nb = texture2D(uNoise, yon * (fB.y + h) * 0.24 + sd * 3.0); n = mix(na, nb, gec);
    vec4 n2 = mix(texture2D(uNoise, yon * (ra + h * 1.5) * 0.66 + (n.rg - 0.5) * 0.30), texture2D(uNoise, yon * (fB.y + h * 1.5) * 0.66 + (n.rg - 0.5) * 0.30), gec);
    float d = n.r * 0.52 + n2.g * 0.30 + n.a * 0.18, body = smoothstep(0.24 + 0.50 * v, 0.46 + 0.46 * v, d + 0.15 * (1.0 - v)) * (0.55 + 0.45 * smoothstep(0.34, 0.58, n.g)), show = smoothstep(0.02, 0.10, k) * (1.0 - smoothstep(0.55, 1.0, k)), back = pow(clamp(dot(-V, uSunDir), 0.0, 1.0), 3.0), top = smoothstep(0.15, 0.85, v + (d - 0.5) * 0.6);
    cov = clamp(body * show * smoothstep(1.0, 0.72, v) * min(length(col), 1.0) * 1.15, 0.0, 0.86);
    mat = fC.rgb * (0.62 + 0.75 * d) * (uAmb * (0.9 + 0.4 * v) + uSunC * (0.45 + 0.55 * top + 1.6 * back * top + 1.8 * night * top)); near = smoothstep(1.2, 3.8, dist);
    b = body * show * (0.04 + 0.15 * top) * smoothstep(1.0, 0.72, v) * pow(1.0 - k, 1.6) * (fC.a - 1.0); col = vec3(1.0, 0.74, 0.44) * mix(1.0, 0.55, night); cover = 0.0;
  } else {
    float head = min(1.0, age * 70.0 / fB.z), vis = step(u, head), tail = smoothstep(k * 1.25 - 0.25, k * 1.25 + 0.15, u), g = max(0.0, 1.0 - x * x), tip = exp(-(head - u) * fB.z * 0.9) * (1.0 - smoothstep(0.1, 0.25, age));
    b = vUv.z < 0.5 ? g * g * 0.16 : vUv.z < 1.5 ? g * (1.3 + tip * 4.0) * (1.0 - k) * (0.35 + 0.9 * n.r) : g * 0.45 * smoothstep(0.25, 0.8, n.r);
    b *= vis * tail * pow(1.0 - k, 0.9) * smoothstep(0.0, 0.10, u) * smoothstep(1.0, vUv.z > 1.5 ? 0.80 : 0.94, u) * uDim; cover = vUv.z < 0.5 ? 0.0 : 0.22; near = smoothstep(0.5, 2.0, dist);
  }
  b *= near * (kind == 9.0 ? 1.0 : fC.a); cov *= near;
  if (b < 0.003 && cov < 0.004) discard;
  vec3 e = col * b;
  gl_FragColor = put(mat, max(cov, min(0.5, max(max(e.r, e.g), e.b) * cover)), e);      // ışıyan az örter: kar ve parlak gökte de okunur
}`;

const SMOKE_V = /* glsl */`
attribute vec4 s0, s1, s2, s3;             // yer+doğum · hız+ömür · boy, tür, tohum, şiddet · renk, alttan vuran kor ışığı (alevde parlaklık)
${CLOCK}
uniform float uHas; uniform vec3 uWind;
varying vec2 vQ; varying vec3 vW; varying vec4 vF;   // vF: kare köşeleri (şimdiki, sonraki)
flat varying vec4 fA, fC;                  // tür, ömür oranı, kareler arası pay, tohum · renk+saydamlık
flat varying vec2 fS;                      // boy, kor ışığı
${TERRAIN}
#include <fog_pars_vertex>
vec2 cell(float f) { return vec2(mod(f, 8.0), 7.0 - floor(f / 8.0)); }
void main() {
  float age = uTime - s0.w, k = age / s1.w, kind = s2.y, sd = s2.z;
  if (k < 0.0 || k >= 1.0) ${DEAD}
  bool foot = kind == 1.0 || kind == 3.0;
  float drag = kind == 0.0 ? 1.5 : kind == 1.0 ? 2.6 : 2.3, run = (1.0 - exp(-drag * age)) / drag, inv = 1.0 - k, size = s2.x;
  vec3 p = s0.xyz + s1.xyz * run;
  if (foot) p.y = s0.y + terr(p.xz) - terr(s0.xz); else { p += uWind * (kind == 0.0 ? 0.7 : 0.3) * age * k; p.y += (kind == 0.0 ? 0.32 : 0.03) * age; }
  vec4 mvPosition = viewMatrix * vec4(p, 1.0);
  float d = length(mvPosition.xyz), a = 0.0;
  if (d < 0.5) ${DEAD}
  vec2 q = position.xy;
  if (foot) {                              // alev ve toprak fıskiyesi: dik duran levha, dibi yerde; hızına ve rüzgâra yatar
    vec3 V = p - cameraPosition; vec2 r = normalize(vec2(-V.z, V.x) + 1e-5); float t = q.y + 0.5, hh = size * (kind == 1.0 ? 1.23 : 1.0) * (0.72 + 0.62 * fract(sd * 5.3));
    vec3 o = vec3(r.x * q.x * size, (t - 0.045) * hh, r.y * q.x * size); o.xz += (s1.xz * 0.09 + uWind.xz * 0.18) * t * t * hh;
    vW = p + o; mvPosition = viewMatrix * vec4(vW, 1.0);
    a = s2.w * (1.0 - smoothstep(0.80, 1.0, k)) * smoothstep(0.9, 2.1, d) * mix(1.0, 0.7, smoothstep(1.6, 0.6, d / size));
  } else {
    float grow = kind == 2.0 ? mix(0.42, 1.0, 1.0 - inv * inv * inv) : mix(0.42, 1.0, 1.0 - inv * inv); size *= uHas > 0.5 ? mix(1.0, 1.55, grow) : grow;      // atlasta öbek karenin içinde kendisi büyür
    float w = (kind == 2.0 ? 0.35 : 0.9) * (fract(sd * 7.13) - 0.5) * (1.0 + 0.5 * k), sn = sin(w), cs = cos(w); vec2 off = mat2(cs, sn, -sn, cs) * q * size;
    mvPosition.xy += off;
    vW = p + vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * off.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * off.y;
    a = s2.w * smoothstep(0.0, 0.08, k) * (1.0 - smoothstep(0.35, 1.0, k)) * smoothstep(0.5, 1.5, d) * mix(1.0, 0.6, smoothstep(1.2, 0.2, d / max(size, 0.1)));
  }
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
  // Kareler: duman ve toz 64 (R, B) · alev iki çeşit 24, toprak 16 (G)
  #ifdef FX_LITE
    float F = 32.0, sk = 2.0;
  #else
    float F = 64.0, sk = 1.0;
  #endif
  float from = 0.0, f;
  if (foot) { sk = 1.0; F = kind == 1.0 ? 24.0 : 16.0; from = kind == 3.0 ? 48.0 : fract(sd * 11.7) > 0.5 ? 24.0 : 0.0; f = (kind == 1.0 ? 0.11 + 0.89 * pow(k, 0.66) : pow(k, 0.85) * 0.86) * (F - 1.001); }
  else f = (kind == 2.0 ? 0.06 + pow(k, 0.7) * 0.78 : 0.16 + pow(k, 0.75) * 0.66) * (F - 1.001);      // ilk kareler yusyuvarlak öbek: atlanır
  float i = floor(f);
  vQ = vec2(fract(sd * 3.7) > 0.5 ? q.x : -q.x, q.y);
  vF = vec4(cell(from + i * sk), cell(from + (i + 1.0) * sk));
  fA = vec4(kind, k, f - i, sd); fS = vec2(size, s3.w); fC = vec4(s3.rgb, a);
}`;
const SMOKE_F = /* glsl */`
${CLOCK}
uniform sampler2D uAtlas, uNoise; uniform float uHas, uMin; uniform vec3 uAmb, uSunC, uSunV;
varying vec2 vQ; varying vec3 vW; varying vec4 vF; flat varying vec4 fA, fC; flat varying vec2 fS;
${TERRAIN}
${FOG_F}
vec3 atl(vec2 q) { vec2 c = clamp(q + 0.5, 0.012, 0.988); return mix(texture2D(uAtlas, (vF.xy + c) / 8.0).rgb, texture2D(uAtlas, (vF.zw + c) / 8.0).rgb, fA.z); }
float pick(vec3 t) { return fA.x == 0.0 ? t.r : t.b; }
float puff(vec2 q) {                       // atlas yokken: kenarı gürültüyle yenen öbek
  vec2 o = vec2(fA.w * 13.7, fA.w * 5.1); float n = texture2D(uNoise, q * 0.42 + o + vec2(0.0, -0.10 * fA.y)).r * 0.65 + texture2D(uNoise, q * 1.1 + o.yx).g * 0.35;
  return smoothstep(0.0, 0.55, 1.02 - length(q) * 1.9 - (1.0 - n) * (0.35 + 0.45 * fA.y) + 0.10);
}
void main() {
  if (fC.a < 0.004) discard;
  float k = fA.y;
  if (fA.x == 1.0 || fA.x == 3.0) {        // yere basanlar
    vec4 l = texture2D(uNoise, vec2(vQ.x * 0.55 + fA.w * 7.3, vQ.y * 0.50 + fA.w * 3.1 - (fA.x == 1.0 ? uTime * 0.6 : 0.0)));
    vec2 q = vQ + (l.rg - 0.5) * (fA.x == 1.0 ? vec2(0.080, 0.100) : vec2(0.05)) * smoothstep(-0.5, 0.0, vQ.y);      // aynı kare iki yerde aynı görünmesin
    float v = uHas > 0.5 ? atl(q).g : puff(vec2(q.x * 1.25, q.y * 0.8 + 0.12)) * (0.45 + 0.6 * (0.5 - q.y)) * (1.0 - 0.6 * k), base = smoothstep(-0.06, 0.09, vW.y - terr(vW.xz));
    if (fA.x == 3.0) {
      float a = clamp(v * 1.1, 0.0, 1.0) * base * fC.a; if (a < 0.004) discard;
      vec3 c = fC.rgb * (0.40 + 0.95 * l.g) * (uAmb * (0.8 + 0.4 * vQ.y) + uSunC * (0.42 + 0.30 * vQ.y));
      if (fS.y < 0.0) { gl_FragColor = put(c, a, (fC.rgb + vec3(0.10, 0.16, 0.26)) * -fS.y * a * pow(1.0 - k, 3.0) * (0.35 + 0.9 * l.r) * uDim); return; }      // şimşeğin aydınlattığı toprak
      gl_FragColor = put(c, a, vec3(0.42, 0.10, 0.012) * a * fS.y * (1.0 - k) * (1.0 - k) * pow(clamp(0.25 - vQ.y, 0.0, 0.8), 2.0));
      return;
    }
    v = clamp(v * (1.10 - 0.16 * k) - (1.0 - l.g) * 0.10, 0.0, 1.0) * base;
    float a = smoothstep(0.03, 0.46, v) * fC.a; if (a < 0.004) discard;
    // Isı rengi: kızıl kenar, turuncu gövde, sarı öz; soğuyan yer isli ve örter
    vec3 e = vec3(0.62, 0.085, 0.005) * smoothstep(0.04, 0.34, v) + vec3(1.35, 0.50, 0.040) * smoothstep(0.24, 0.62, v) + vec3(1.20, 0.92, 0.30) * smoothstep(0.58, 0.95, v);
    gl_FragColor = put(vec3(0.050, 0.042, 0.036) * (uAmb + uSunC * 0.4), a * 0.80, e * fC.rgb * fC.a * fS.y * mix(0.62, 1.30, (uDim - 0.58) / 0.42));
    return;
  }
  float r2 = dot(vQ, vQ) * 4.0; if (r2 > 1.9) discard;
  float t, sh = 0.0;
  if (uMin > 0.5) { t = 1.0 - smoothstep(0.0, 1.0, sqrt(r2)); t *= 0.85; }                    // en alt kademe: düz leke
  else if (uHas > 0.5) {
    t = min(1.0, pick(atl(vQ)) * 1.35);
    #ifndef FX_LITE
      sh = pick(atl(vQ + uSunV.xy * 0.07)) * 1.35 - t * 0.35;                                         // güneşe doğru yoğunluk = öz gölge
    #endif
  } else { t = puff(vQ); sh = puff(vQ + uSunV.xy * 0.12) - t * 0.35; }
  float edge = 1.0 - smoothstep(0.72, 1.0, sqrt(r2) * 0.80);
  t *= edge;
  #ifndef FX_LITE
    t *= smoothstep(-0.02, 0.10 + 0.22 * fS.x, vW.y - terr(vW.xz));                             // yere bıçak gibi girmesin
  #endif
  float a = clamp(t * 1.15, 0.0, 1.0) * fC.a; if (a < 0.004) discard;
  vec3 n = normalize(vec3(vQ * 2.0, 0.75)); float d = 0.5 + 0.5 * dot(n, uSunV);
  vec3 light = uAmb * (0.85 + 0.3 * vQ.y) + uSunC * (0.18 + 0.72 * d * d) * exp(-1.5 * max(sh, 0.0));
  vec3 lit = vec3(0.0);
  if (fS.y < 0.0) {
    float night = clamp((1.0 - uDim) / 0.42, 0.0, 1.0), thin = smoothstep(0.85, 0.15, t);
    light += uSunC * d * d * thin * (0.35 + 2.4 * night); lit = fC.rgb * vec3(1.0, 0.84, 0.62) * -fS.y * pow(1.0 - k, 2.2) * (0.35 + 0.65 * d) * mix(1.0, 0.50, night);
  }
  float under = max(fS.y, 0.0) * pow(1.0 - k, 4.0) * pow(clamp(0.40 - vQ.y * 1.5, 0.0, 1.0), 2.0);                  // altındaki alevin dumana vuran ışığı
  gl_FragColor = put(fC.rgb * light, a, vec3(0.34, 0.085, 0.010) * under * a * t + lit * a);
}`;

// ---------------------------------------------------------------- yedek dokular ve geometriler

/** Döşenen gürültü (128²): R iri küme, G ince ayrıntı, B hücre kenarına uzaklık, A hücre no */
async function noiseTexture(step) {
  const N = 128, px = new Uint8Array(N * N * 4), rnd2 = new Float32Array(4096), C = 9, cx = new Float32Array(C * C), cy = new Float32Array(C * C);
  for (let i = 0; i < 4096; i++) rnd2[i] = rnd();
  for (let i = 0; i < C * C; i++) { cx[i] = rnd(); cy[i] = rnd(); }
  const vn = (x, y, n, o) => {
    const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b);
    const h = (p, q) => rnd2[(((q % n) * n + (p % n)) * 7 + o) & 4095];
    return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
  };
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N, o = (y * N + x) * 4;
      const a = vn(u * 4, v * 4, 4, 0) * 0.5 + vn(u * 8, v * 8, 8, 311) * 0.27 + vn(u * 16, v * 16, 16, 733) * 0.15 + vn(u * 32, v * 32, 32, 97) * 0.08;
      const b = vn(u * 16, v * 16, 16, 1201) * 0.55 + vn(u * 32, v * 32, 32, 2003) * 0.45;
      const gx = u * C, gy = v * C, ix = Math.floor(gx), iy = Math.floor(gy); let d1 = 9, d2 = 9, id = 0;
      for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) {
        const c = ((iy + q + C) % C) * C + ((ix + p + C) % C), dx = ix + p + cx[c] - gx, dy = iy + q + cy[c] - gy, d = Math.sqrt(dx * dx + dy * dy);
        if (d < d1) { d2 = d1; d1 = d; id = c; } else if (d < d2) d2 = d;
      }
      px[o] = Math.max(0, Math.min(255, (a - 0.5) * 420 + 128)); px[o + 1] = Math.max(0, Math.min(255, (b - 0.5) * 330 + 128)); px[o + 2] = Math.min(255, (d2 - d1) * 255); px[o + 3] = (id * 37 % (C * C)) / (C * C) * 255;
    }
    if ((y & 7) === 7) await step();
  }
  return dataTexture(px, N, true);
}

// ---------------------------------------------------------------- savuruş izi
// Silah ucunun ardındaki hareket bulanıklığı. Örnek başına namlunun iki anı arasında süpürdüğü yüzey: köşede uç eğri, dip düz geçilir;
// yaşı köşe gölgelendiricisi hesaplar. Işık saçmaz: günün ışığını alan çelik tellerdir, yalnız taze ucunda ince bir parıltı vardır.
const IZ_CAP = 1100, IZ_ROW = 5, IZ_COL = 6;
const IZ_V = /* glsl */`
attribute vec4 t0, t1, t2, t3, t4, t5;     // önceki uç+an · önceki dip+güç · uç+an · dip+güç · önceki uçta teğet+ömür · uçta teğet+tohum
${CLOCK}
varying vec4 vI;                           // namlu boyunca yer (0 uç), güç, gençlik, tohum
varying vec3 vNv, vPv;
#include <fog_pars_vertex>
void main() {
  float u = position.x, v = position.y, age = (uTime - mix(t0.w, t2.w, u)) / t4.w;
  if (uTime - t2.w >= t4.w || uTime < t0.w) ${DEAD}
  float genc = clamp(1.0 - age, 0.0, 1.0), u2 = u * u, u3 = u2 * u;
  vec3 uc = t0.xyz * (2.0 * u3 - 3.0 * u2 + 1.0) + t4.xyz * (u3 - 2.0 * u2 + u) + t2.xyz * (3.0 * u2 - 2.0 * u3) + t5.xyz * (u3 - u2);
  vec3 dip = mix(t1.xyz, t3.xyz, u), git = t2.xyz - t0.xyz, boy = uc - dip;
  float en = mix(0.10, 0.80, genc * sqrt(genc));                              // kuyruk iki yandan incelir: ortası ucun biraz altında kalır
  vec3 p = uc - boy * (0.26 * (0.80 - en) + v * en);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  vI = vec4(v, mix(t1.w, t3.w, u) * smoothstep(0.4, 2.2, -mv.z) * (1.0 - smoothstep(13.0, 19.0, -mv.z)), genc, t5.w);
  vNv = mat3(viewMatrix) * cross(boy, git); vPv = mv.xyz;
  gl_Position = projectionMatrix * mv;
  vec4 mvPosition = mv;
  #include <fog_vertex>
}`;
const IZ_F = /* glsl */`
uniform vec3 uAmb, uSunC, uSunV;
varying vec4 vI; varying vec3 vNv, vPv;
${FOG_F}
${HASH}
float tel(float x) { float i = floor(x), f = x - i; f *= f * (3.0 - 2.0 * f); return mix(h11(i + vI.w), h11(i + 1.0 + vI.w), f); }
void main() {
  float v = clamp(vI.x, 0.0, 1.0), g = clamp(vI.z, 0.0, 1.0);                          // kenar pikselinde aralığın dışına taşar: pow sayı vermezdi
  vec3 n = normalize(vNv + 1e-6), bak = normalize(vPv);
  float yuz = smoothstep(0.04, 0.30, abs(dot(n, bak)));                               // yandan bakılan yüzey tek piksele iner, noktalı çizgi olurdu: söner
  float tl = tel(v * 7.0) * 0.65 + tel(v * 19.0 + 5.0) * 0.35;                        // namlunun geçtiği yoldaki yumuşak teller
  float bant = smoothstep(0.0, 0.30, v) * (1.0 - smoothstep(0.24, 1.0, v)); bant *= mix(bant, 1.0, 0.35);      // ucun biraz altında tepe; iki kenarda da 0
  vec3 isik = uAmb + uSunC * (0.30 + 0.30 * abs(dot(n, uSunV)));
  float gun = smoothstep(0.05, 0.75, dot(isik, vec3(0.30, 0.55, 0.15)));              // karanlıkta iz de söner
  float a = yuz * vI.y * g * sqrt(g) * bant * (0.34 + 0.30 * tl) * mix(0.45, 1.0, gun);
  if (a < 0.004) discard;
  vec3 h = normalize(uSunV - bak);
  vec3 celik = mix(vec3(0.44, 0.47, 0.52), vec3(0.60, 0.63, 0.68), tl) * isik;
  vec3 isil = uSunC * vec3(1.0, 0.97, 0.90) * 0.16 * pow(abs(dot(n, h)), 8.0) * a * g;
  gl_FragColor = put(celik, min(a, 0.40), isil);
}`;

function dataTexture(px, n, wrap) {
  const t = new THREE.DataTexture(px, n, n, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

/** vfx_crack.webp yoksa: dallanan çatlak (256²), aynı kanallar */
async function crackTexture(step) {
  const N = 256, px = new Uint8Array(N * N * 4), arms = 10;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const o = (y * N + x) * 4, dx = (x / N - 0.5) * 2, dy = (y / N - 0.5) * 2, r = Math.sqrt(dx * dx + dy * dy);
    px[o + 1] = Math.min(255, r * 255); px[o + 2] = Math.max(0, 1 - r * 1.15) ** 0.8 * 190 * (0.8 + 0.2 * Math.sin(dx * 9 + 2) * Math.sin(dy * 8)); px[o + 3] = 255;
  }
  await step();
  const seg = (x0, y0, x1, y1, w0, w1, g0, g1) => {
    const m = 5 / N + w0, a = (v) => Math.max(0, Math.floor((v / 2 + 0.5) * N)), b = (v) => Math.min(N - 1, Math.ceil((v / 2 + 0.5) * N)), dx = x1 - x0, dy = y1 - y0, l = dx * dx + dy * dy || 1e-9;
    for (let y = a(Math.min(y0, y1) - m); y <= b(Math.max(y0, y1) + m); y++) for (let x = a(Math.min(x0, x1) - m); x <= b(Math.max(x0, x1) + m); x++) {
      const X = (x / N - 0.5) * 2, Y = (y / N - 0.5) * 2, t = Math.max(0, Math.min(1, ((X - x0) * dx + (Y - y0) * dy) / l)), d = Math.sqrt((X - x0 - dx * t) ** 2 + (Y - y0 - dy * t) ** 2), w = w0 + (w1 - w0) * t, v = Math.max(0, Math.min(1, (w - d) / (w * 0.7) + 0.25)) * 255, o = (y * N + x) * 4;
      if (v > px[o]) { px[o] = v; px[o + 1] = (g0 + (g1 - g0) * t) * 255; px[o + 2] = Math.max(px[o + 2], v * 0.9); }
    }
  };
  const walk = (x, y, a, len, w, g, depth) => {
    const n = Math.ceil(len / 0.055);
    for (let i = 0; i < n; i++) {
      a += (rnd() - 0.5) * 1.1; const nx = x + Math.cos(a) * 0.055, ny = y + Math.sin(a) * 0.055, w1 = w * (1 - 0.8 / n);
      if (nx * nx + ny * ny > 0.93) return;
      seg(x, y, nx, ny, w, w1, g, Math.min(1, g + 0.055)); x = nx; y = ny; w = w1; g = Math.min(1, g + 0.055); a += (Math.atan2(y, x) - a) * 0.12 * (Math.abs(Math.atan2(y, x) - a) < 2 ? 1 : 0);
      if (depth < 2 && rnd() < 0.28) walk(x, y, a + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.5), (len - i * 0.055) * (0.3 + rnd() * 0.35), w * 0.6, g, depth + 1);
    }
  };
  for (let i = 0; i < arms; i++) { walk(0, 0, (i + rnd() * 0.7) / arms * 6.283, 0.72 + rnd() * 0.25, 0.018, 0, 0); await step(); }
  return dataTexture(px, N, false);
}

/** Nesne birleşimi: { pos, nrm, col, ext, part, idx } dizilerine parça parça eklenir */
const FINE = 48;
/** -1..1 kare ızgara (y = 0) + tehlike perdesi (y = 1: x çevre boyu 0..1, z yükseklik 0/1); dizinde önce ince, sonra kaba (sade kademe) üçgenler */
function gridGeometry() {
  const S = FINE + 1, V = S * S, pos = new Float32Array((V + (VEIL + 1) * 2) * 3), idx = [];
  for (let z = 0, o = 0; z < S; z++) for (let x = 0; x < S; x++) { pos[o++] = x / FINE * 2 - 1; pos[o++] = 0; pos[o++] = z / FINE * 2 - 1; }
  for (let i = 0, o = V * 3; i <= VEIL; i++) for (let h = 0; h < 2; h++) { pos[o++] = i / VEIL; pos[o++] = 1; pos[o++] = h; }
  for (const s of [1, 2]) {
    for (let z = 0; z < FINE; z += s) for (let x = 0; x < FINE; x += s) { const a = z * S + x; idx.push(a, a + S * s, a + s, a + s, a + S * s, a + S * s + s); }
    for (let i = 0; i < VEIL; i++) { const a = V + i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
  return g;
}

/** Bağımsız şeritler: (u 0..1, şeridin yanı 0/1, şerit no). Yüzeylerde üst üste dizilip bütün olur, çizgilerde her biri ayrı kuşaktır */
function stripGeometry() {
  const pos = [], idx = [];
  for (let s = 0; s < STRIPS; s++) for (let i = 0; i <= SEGS; i++) {
    const a = pos.length / 3; pos.push(i / SEGS, 0, s, i / SEGS, 1, s);
    if (i < SEGS) idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return g;
}

/** Savuruş izinin yaması: x süpürme boyunca, y namlu boyunca (0 uç, 1 dip) */
function izGeometry() {
  const pos = [], idx = [], S = IZ_ROW + 1;
  for (let i = 0; i <= IZ_COL; i++) for (let j = 0; j < S; j++) pos.push(i / IZ_COL, j / IZ_ROW, 0);
  for (let i = 0; i < IZ_COL; i++) for (let j = 0; j < IZ_ROW; j++) { const a = i * S + j; idx.push(a, a + 1, a + S, a + S, a + 1, a + S + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return g;
}

// ---------------------------------------------------------------- tamponlar

/** Örnekli ağ + tek iç içe tampon */
function instanced(base, material, cap, names, order) {
  const n = names.length * 4, a = new Float32Array(cap * n), buf = new THREE.InstancedInterleavedBuffer(a, n).setUsage(THREE.DynamicDrawUsage), geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  for (const k in base.attributes) geo.setAttribute(k, base.attributes[k]);
  names.forEach((k, i) => geo.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)));
  geo.instanceCount = 0;
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = order; mesh.visible = false;
  return { mesh, geo, buf, a, n };
}

/** Yuvalı akış: yaşayanlar tamponun başına sıkıştırılır (ölü yuva için köşe işlenmez), yalnız bir şey değişince yüklenir.
 *  Zemin (type 1) doğuş sırasıyla çizilir: yeni iz eskisinin üstüne; sınır ve hat (tür 2-6) hepsinin üstüne, yanık toprakta da okunur */
class Slots {
  constructor(type, base, material, cap, names, order, end) {
    Object.assign(this, instanced(base, material, cap, names, order));
    this.type = type; this.cap = cap; this.endAt = end; this.row = new Float32Array(cap * this.n);
    this.end = new Float32Array(cap); this.gen = new Uint16Array(cap); this.live = 0; this.dirty = false; this.range = { start: 0, count: 0 };
    this.sira = new Uint8Array(cap); this.key = new Float32Array(cap);
  }

  /** Boş yuva; yoksa bitişi en yakın olan */
  take(t) {
    let best = 0;
    for (let i = 0; i < this.cap; i++) { if (this.end[i] <= t) { best = i; break; } if (this.end[i] < this.end[best]) best = i; }
    this.gen[best] = this.gen[best] % 8000 + 1; this.dirty = true;
    return best;
  }
  id(i) { return this.gen[i] * 65536 + this.type * 256 + i; }

  flush(T) {
    const { end, row, a, n, cap } = this, t = T[0];
    let m = 0;
    for (let i = 0; i < cap; i++) if (end[i] > t) m++;
    if (m !== this.live || this.dirty) {
      const { sira, key } = this, yer = this.type === 1; m = 0;
      for (let i = 0; i < cap; i++) if (end[i] > t) {
        const no = row[i * n + 7]; let q = m++;
        key[i] = yer ? row[i * n + 3] + (no > 1 && no < 7 ? 1e5 : 0) : 0;
        while (q > 0 && key[sira[q - 1]] > key[i]) { sira[q] = sira[q - 1]; q--; }
        sira[q] = i;
      }
      for (let k = 0; k < m; k++) for (let j = 0, s = sira[k] * n, d = k * n; j < n; j++) a[d + j] = row[s + j];
      this.live = m; this.dirty = false;
      this.range.count = m * n; this.buf.updateRanges.length = 0;
      if (m) { this.buf.updateRanges.push(this.range); this.buf.needsUpdate = true; }
    }
    this.geo.instanceCount = m; this.mesh.visible = m > 0;
    return m > 0 ? 1 : 0;
  }
  clear() { this.end.fill(0); this.dirty = true; }
  dispose() { this.mesh.removeFromParent(); this.geo.dispose(); this.mesh.material.dispose(); }
}

/** Halka akış (duman): sıra başına bir yazış; hepsi ölünce başa döner, böylece az dumanda az köşe işlenir */
class Ring {
  constructor(base, material, cap, names, order) {
    Object.assign(this, instanced(base, material, cap, names, order));
    this.cap = cap; this.head = 0; this.top = 0; this.lo = cap; this.hi = 0; this.until = new Float64Array(1); this.range = { start: 0, count: 0 };
  }
  at(death, cap) {
    const i = this.head < cap ? this.head : 0;
    this.head = i + 1;
    if (i < this.lo) this.lo = i; if (i >= this.hi) this.hi = i + 1; if (i >= this.top) this.top = i + 1;
    if (death > this.until[0]) this.until[0] = death;
    return i * this.n;
  }
  flush(T) {
    if (this.until[0] <= T[0]) { this.head = this.top = this.hi = 0; this.lo = this.cap; this.geo.instanceCount = 0; this.mesh.visible = false; return 0; }
    if (this.hi > this.lo) {
      this.range.start = this.lo * this.n; this.range.count = (this.hi - this.lo) * this.n;
      this.buf.updateRanges.length = 0; this.buf.updateRanges.push(this.range); this.buf.needsUpdate = true;
      this.lo = this.cap; this.hi = 0;
    }
    this.geo.instanceCount = this.top; this.mesh.visible = true;
    return 1;
  }
  clear() { this.until[0] = 0; }
  dispose() { this.mesh.removeFromParent(); this.geo.dispose(); this.mesh.material.dispose(); }
}

// ---------------------------------------------------------------- kurulum

const WHITE = { x: 0, y: 0, z: 0, r: 1, len: 0, fx: 0, fz: 1, vx: 0, vy: 0, vz: 0, size: 1, life: 1, delay: 0, color: 0xffffff, heat: 0, glow: 0, k: 1, seed: 0.3 };

/** load: { atlas, crack } (doku); null olan kodla çizilen yedekle çalışır */
export async function createFx(ctx, load) {
  const step = slicer(), own = [], tint = new THREE.Color(), group = new THREE.Group();
  group.name = 'fpVfx';
  await turn();
  const noise = await noiseTexture(step), crack = load?.crack || await crackTexture(step), blank = dataTexture(new Uint8Array(4), 1, false);
  crack.anisotropy = 8;                                                // yatık bakışta ince dallar silinmesin
  own.push(noise, blank); if (!load?.crack) own.push(crack);
  const flat = new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType); flat.needsUpdate = true; own.push(flat);

  const U = {
    uClock: { value: new Float32Array([0, 1, 0]) }, uAmb: { value: new THREE.Color(0.35, 0.38, 0.42) }, uSunC: { value: new THREE.Color(1, 0.95, 0.85) },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunV: { value: new THREE.Vector3(0, 1, 0) },
    uHeight: { value: flat }, uHK: { value: new THREE.Vector4(0, 0, 1, 1) }, uWaterY: { value: -99 }, uIce: { value: 0 },
    uBr: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(1e6, 1e6, 1, 0)) }, uWind: { value: new THREE.Vector3(0.6, 0, 0.35) },
    uNoise: { value: noise }, uCrack: { value: crack }, uAtlas: { value: load?.atlas || blank }, uHas: { value: load?.atlas ? 1 : 0 }, uMin: { value: 0 },
  };
  const material = (vertexShader, fragmentShader) => {
    const m = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...U, ...THREE.UniformsLib.fog }, fog: true, side: THREE.DoubleSide,
      transparent: true, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthWrite: false, defines: lite(ctx.quality.tier) });
    m.userData.tierDefines = lite;            // renderer.js kademe değişmeden önce öteki çeşidi arka planda derler
    return m;
  };

  const quad = new THREE.BufferGeometry();
  quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3)); quad.setIndex([0, 1, 2, 0, 2, 3]);
  const grid = gridGeometry(); await step();
  const strips = stripGeometry(), izGeo = izGeometry();
  own.push(quad, grid, strips, izGeo);
  const five = (c) => [0, 1, 2, 3, 4].map((i) => c + i);
  const gs = new Slots(1, grid, material(GROUND_V, GROUND_F), 40, five('g'), 2, 17), as = new Slots(2, strips, material(AIR_V, AIR_F), 48, five('a'), 19, 17);
  const sm = new Ring(quad, material(SMOKE_V, SMOKE_F), SMOKES, ['s0', 's1', 's2', 's3'], 17), iz = new Ring(izGeo, material(IZ_V, IZ_F), IZ_CAP, ['t0', 't1', 't2', 't3', 't4', 't5'], 18), all = [gs, as], nearEnd = new Float32Array(NEAR_MAX);
  group.add(gs.mesh, as.mesh, sm.mesh, iz.mesh);
  ctx.root.add(group);

  // Ondalıklı durum tek dizide: [saat, saatin başı]
  const T = new Float64Array(2); T[1] = performance.now();
  let version = -1, smokeCap = SMOKES, hemis = [], calls = 0, bridged = false;

  /** Kare dışından (olaydan) çağrılınca saat geride kalmış olabilir */
  const now = () => { const t = (performance.now() - T[1]) / 1000; if (t - T[0] > 0.25) T[0] = t; return T[0]; };
  /** o.color: onaltılık sayı, [r, g, b] (doğrusal) ya da THREE.Color; 0 ve boş = türün rengi */
  function paint(a, i, c, def) {
    if (c && typeof c === 'object') { if (c.isColor) tint.copy(c); else { tint.r = c[0]; tint.g = c[1]; tint.b = c[2]; } } else tint.setHex(c || def);
    a[i] = tint.r; a[i + 1] = tint.g; a[i + 2] = tint.b;
  }
  const seedOf = (o) => (o.seed === undefined ? rnd() : o.seed - Math.floor(o.seed));
  const heightAt = (x, z) => (ctx.ground?.height ? ctx.ground.height(x, z) : 0);

  /** Yön: hız doluysa hızdan, değilse fx, fz; ikisi de yoksa -Z */
  function aim(a, i, o, flatDir) {
    let x = o.vx || 0, y = flatDir ? 0 : o.vy || 0, z = o.vz || 0, l = Math.sqrt(x * x + y * y + z * z);
    if (l < 0.01) { x = o.fx || 0; y = 0; z = o.fz || 0; l = Math.sqrt(x * x + z * z); if (l < 0.001) { x = 0; z = -1; l = 1; } }
    a[i] = x / l; if (flatDir) a[i + 1] = z / l; else { a[i + 1] = y / l; a[i + 2] = z / l; }
  }

  function writeGround(a, i, o) {
    a[i] = o.x; a[i + 1] = o.y || 0; a[i + 2] = o.z; a[i + 5] = Math.max(0.05, o.r || o.size || 1); a[i + 6] = o.len || o.size || 1; aim(a, i + 8, o, true);
  }
  function writeAir(a, i, o) {
    const kind = a[i + 7], len = o.len || o.size || 8;
    a[i] = o.x; a[i + 1] = o.y || 0; a[i + 2] = o.z; a[i + 5] = Math.max(0.01, o.r || o.size || 1); a[i + 6] = len; aim(a, i + 8, o, false);
    if (kind === 5 && !(o.vx || o.vy || o.vz)) {                       // uçuş izi hedefin yerinde biter
      const dy = heightAt(o.x + a[i + 8] * len, o.z + a[i + 10] * len) + 0.2 - a[i + 1], l = Math.sqrt(len * len + dy * dy);
      a[i + 8] *= len / l; a[i + 9] = dy / l; a[i + 10] *= len / l; a[i + 6] = l;
    }
  }
  function begin(S, i, o, lifeAt, t) {
    const a = S.row, r = i * S.n, born = t + (o.delay || 0), life = Math.max(0.02, o.life || 1);
    a[r + 3] = born; a[r + lifeAt] = life; a[r + S.endAt] = S.end[i] = born + life;
    return r;
  }

  function ground(kind, o) {
    const no = GROUND[kind]; if (no === undefined) return 0;
    const i = gs.take(now()), r = begin(gs, i, o, 4, T[0]), a = gs.row;
    a[r + 7] = no; writeGround(a, r, o);
    a[r + 10] = no === 0 || no === 7 ? o.heat || 0 : o.heat || 1; a[r + 11] = o.glow || 0;
    paint(a, r + 12, o.color, GCOL[no]); a[r + 15] = o.k ?? 1; a[r + 16] = seedOf(o);
    return gs.id(i);
  }
  function air(kind, o) {
    const no = AIR[kind]; if (no === undefined) return 0;
    const i = as.take(now()), r = begin(as, i, o, 4, T[0]), a = as.row;
    a[r + 7] = no; writeAir(a, r, o);
    a[r + 11] = o.heat || 1; paint(a, r + 12, o.color, ACOL[no]); a[r + 15] = o.k ?? 1; a[r + 16] = seedOf(o); a[r + 18] = 1e9; a[r + 19] = 0;
    return as.id(i);
  }
  function smoke(kind, o) {
    const no = SMOKE[kind]; if (no === undefined) return;
    const t = now(), life = Math.max(0.05, o.life || 1.2), e = ctx.camera.matrixWorld.elements, dx = o.x - e[12], dy = o.y - e[13], dz = o.z - e[14]; let size = o.size || 0.8;
    if (size > 0.7 && !(no & 1) && dx * dx + dy * dy + dz * dz < 12) {    // göz dibindeki büyük duman sınırlı: ekranı kat kat kaplamasın
      let f = -1;
      for (let i = 0; i < NEAR_MAX; i++) if (nearEnd[i] <= t) { f = i; break; }
      if (f < 0) size = 0.6; else nearEnd[f] = t + life * 0.6;
    }
    const born = t + (o.delay || 0), r = sm.at(born + life, smokeCap), a = sm.a;
    a[r] = o.x; a[r + 1] = o.y || 0; a[r + 2] = o.z; a[r + 3] = born;
    a[r + 4] = o.vx || 0; a[r + 5] = o.vy || 0; a[r + 6] = o.vz || 0; a[r + 7] = life;
    a[r + 8] = size; a[r + 9] = no; a[r + 10] = seedOf(o); a[r + 11] = (o.k ?? 1) * (no === 0 ? 0.62 : no === 2 ? 0.6 : 1);
    paint(a, r + 12, o.color, SCOL[no]); a[r + 15] = no === 1 ? o.heat || 1 : o.heat || 0;
  }
  /** Savuruş izi parçası: D[i..] = uç, dip (6) · P: aynı yuvanın önceki anı (6) · M: iki teğet (6) · Z: [önceki an, şimdi, önceki güç, güç, ömür, tohum] */
  function izle(D, i, P, j, M, Z) {
    const r = iz.at(Z[1] + Z[4], IZ_CAP), a = iz.a;
    a[r] = P[j]; a[r + 1] = P[j + 1]; a[r + 2] = P[j + 2]; a[r + 3] = Z[0]; a[r + 4] = P[j + 3]; a[r + 5] = P[j + 4]; a[r + 6] = P[j + 5]; a[r + 7] = Z[2];
    a[r + 8] = D[i]; a[r + 9] = D[i + 1]; a[r + 10] = D[i + 2]; a[r + 11] = Z[1]; a[r + 12] = D[i + 3]; a[r + 13] = D[i + 4]; a[r + 14] = D[i + 5]; a[r + 15] = Z[3];
    a[r + 16] = M[0]; a[r + 17] = M[1]; a[r + 18] = M[2]; a[r + 19] = Z[4]; a[r + 20] = M[3]; a[r + 21] = M[4]; a[r + 22] = M[5]; a[r + 23] = Z[5];
  }
  const find = (slot) => { const S = all[(slot >> 8 & 255) - 1], i = slot & 255; return S && S.gen[i] === slot >> 16 && S.end[i] > T[0] ? S : null; };
  /** Yeri, yönü ve ölçüyü değiştirir; ömür ve tohum kalır. Hatlarda ve çatlakta kor, sönme ve şiddet de yazılır */
  function move(slot, o) {
    const S = find(slot); if (!S) return;
    const r = (slot & 255) * S.n, a = S.row;
    if (S === gs) { writeGround(a, r, o); if (o.k !== undefined) a[r + 15] = o.k; const no = a[r + 7]; if (no > 1 && no < 6) { a[r + 10] = o.heat; a[r + 11] = o.glow; } } else { writeAir(a, r, o); if (o.k !== undefined) a[r + 15] = o.k; }
    S.dirty = true;
  }
  /** Söndürür: kısa bir solma */
  function kill(slot) {
    const S = find(slot); if (!S) return;
    const i = slot & 255, r = i * S.n, end = T[0] + FADE;
    if (T[0] < S.row[r + 3]) S.end[i] = 0;                             // daha görünmemiş
    else if (end < S.end[i]) S.row[r + S.endAt] = S.end[i] = end;
    S.dirty = true;
  }
  function killAll() { for (let i = 0; i < 2; i++) all[i].clear(); sm.clear(); iz.clear(); nearEnd.fill(0); flush(); }

  function flush() {
    U.uClock.value[0] = T[0];
    calls = gs.flush(T) + as.flush(T) + sm.flush(T) + iz.flush(T);
  }

  function applyTier(q) {
    version = q.version;
    const want = lite(q.tier).FX_LITE, low = q.tier === 'eco', veil = VEIL * 6, full = FINE * FINE * 6;
    for (const m of [gs.mesh.material, as.mesh.material, sm.mesh.material, iz.mesh.material]) if (m.defines.FX_LITE !== want) { m.defines.FX_LITE = want; m.needsUpdate = true; }
    gs.geo.setDrawRange(low ? full + veil : 0, (low ? full / 4 : full) + veil);
    U.uMin.value = q.min ? 1 : 0;
    smokeCap = q.min ? 300 : low ? 540 : q.tier === 'balanced' ? 900 : SMOKES;
  }

  /** Işıklar ve harita: modül sırasına bağlı olmasın diye hazır olunca bağlanır */
  function bind() {
    if (!hemis.length) ctx.scene.traverse((o) => { if (o.isHemisphereLight || o.isAmbientLight) hemis.push(o); });
    const gr = ctx.ground;
    if (gr?.heightTex) { U.uHeight.value = gr.heightTex; if (gr.heightMap) U.uHK.value.copy(gr.heightMap); if (Number.isFinite(gr.waterY)) U.uWaterY.value = gr.waterY; }
    const C = store.continent;
    if (!bridged && C?.edges) {                                        // köprü tablaları (ground_data.js ile aynı hesap)
      bridged = true; let n = 0;
      for (const e of C.edges) if (e.kind === 'bridge' && n < 4) {
        const m = e.path[Math.floor(e.path.length / 2)], A = C.zones[e.zoneA], B = C.zones[e.zoneB], dx = (B.cx - A.cx) / LX, dz = (B.cy - A.cy) / LY, d = Math.sqrt(dx * dx + dz * dz) || 1;
        U.uBr.value[n++].set(m[0] / LX, m[1] / LY, dx / d, dz / d);
      }
    }
  }

  function update(c) {
    T[0] = Math.max(T[0], (fp.now - T[1]) / 1000);
    if (version !== c.quality.version) applyTier(c.quality);
    const live = gs.dirty || as.dirty || gs.live || as.live || sm.until[0] > T[0] || iz.until[0] > T[0];
    if (live) {
      if (!hemis.length || U.uHeight.value !== c.ground?.heightTex) bind();
      const s = c.sun, a = U.uAmb.value, env = fp.env;
      U.uClock.value[1] = 1 - 0.42 * env.night; U.uClock.value[2] = c.post?.fade || 0; U.uIce.value = store.lakesFrozen ? 1 : 0;
      const w = 0.25 + 1.1 * env.wind; U.uWind.value.x = 0.86 * w; U.uWind.value.z = 0.5 * w;
      const sc = U.uSunC.value, si = s.intensity / Math.PI; sc.r = s.color.r * si; sc.g = s.color.g * si; sc.b = s.color.b * si; U.uSunDir.value.copy(c.sunDir);
      U.uSunV.value.copy(c.sunDir).transformDirection(c.camera.matrixWorldInverse);
      if (hemis.length) {
        a.r = a.g = a.b = 0;
        for (let i = 0; i < hemis.length; i++) { const h = hemis[i], k = h.intensity * 0.6, x = h.color, g = h.groundColor || x; a.r += (x.r * 0.7 + g.r * 0.3) * k; a.g += (x.g * 0.7 + g.g * 0.3) * k; a.b += (x.b * 0.7 + g.b * 0.3) * k; }
      }
    }
    flush();
  }

  /** Isıtma: her türden bir tane, görünmez şiddette (k = 0) kameranın önüne; gölgelendirici, doku ve tampon yüklenir */
  function show(on) {
    killAll();
    if (!on) return;
    now(); bind(); if (version !== ctx.quality.version) applyTier(ctx.quality);
    const o = { ...WHITE, k: 0, life: 60, len: 1 }, e = ctx.camera.matrixWorld.elements;
    o.x = e[12] - e[8] * 3; o.y = e[13] - e[9] * 3; o.z = e[14] - e[10] * 3;
    for (const k in GROUND) ground(k, o);
    for (const k in AIR) air(k, o);
    for (const k in SMOKE) smoke(k, o);
    { const D = [o.x + 0.2, o.y, o.z, o.x + 0.2, o.y - 0.3, o.z], P = [o.x, o.y, o.z, o.x, o.y - 0.3, o.z]; izle(D, 0, P, 0, [0.2, 0, 0, 0.2, 0, 0], [T[0], T[0], 0, 0, 60, 0.5]); }
    T[0] += 0.01; flush();
  }

  function dispose() {
    gs.dispose(); as.dispose(); sm.dispose(); iz.dispose(); group.removeFromParent();
    for (const x of own) x.dispose();                                  // verilen varlıkları (atlas, çatlak) yükleyen bırakır
    hemis = [];
  }

  applyTier(ctx.quality); bind();
  return { group, ground, air, smoke, izle, saat: T, move, kill, killAll, update, show, dispose, get calls() { return calls; } };
}
