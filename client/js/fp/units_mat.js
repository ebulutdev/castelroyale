// Birliklerin malzemeleri: iskelet, takım kumaşı, yakın ayrıntı, kenar ışığı, yer gölgesi ve levha gölgelendiricileri (units.js kullanır).
//
//  * Ağın normali `aNrm` özniteliğindedir. three r188, `normal` adlı öznitelik bulamayınca FLAT_SHADED'ı kendisi açar ve
//    asker yüz yüz köşeli görünür; gölgelendiricinin başındaki #undef bunu geri alır.
//  * Metal, gökyüzünün yansıma haritasını (scene.environment, sky.js) kullanır: gerçek metalliktir, ayrı matcap yoktur.
//  * Malzeme sınıfı köşenin pürüz değerinden okunur; değerler art/fp/export_units.py → SINIF ile aynı olmalıdır.
//  * Yakın ayrıntı (zincir halkası, dokuma, deri damarı, çizik) dokusuzdur: bağlanma konumundan hesaplanır, 6-12 m arasında
//    ve piksel yetmeyince söner. Uzaktaki asker bu hesabı hiç yapmaz.
//  * Örnek tohumu (isteğe bağlı) i2.w'dedir: değer ≤ 1.5 ise yalnız darbe parlaması; değilse 2 + tohum (0..250) + parlama × 0.99.
//    Tohum yoksa herkes ölçüsünde ve kendi renginde çizilir.
//  * Askerin ve atlının bütün ağları (patch'e skin.maps verilir) dokuludur: köşe başına dört kemik (aBnd, aWgt), renk ve normal dokudan gelir.
//    Dokusuz yol (köşe rengi, aCol) kurdun orta ve uzak ağı içindir.
//  * i2.w'nin üst bitleri: +512 başı kopmuş gövde (baş boyna çöker, kesik kızıl), +1024 yalnız baş (i0 = başın yeri, i1 = dönüşü).
//    Gölge ağında aynı bilgi eksiyle gelir: gölge payı − 2 ya da − 4.
//  * i4 gövde ekleri (yazan: units.js): öne ve yana yatma (rad), baş ve omuz bakışı (rad), darbe sarsıntısı. Kemik başına payları EK tablosunda.
//    Kumaş, kuyruk ve tuğ salınımı ile nefes yalnız SAL_M metreye kadar hesaplanır; gölgesiz kademelerde kapalıdır.
//  * Zırh çeşidi askerin değil sahibindir: renginden TAKIM tablosunun bir satırı seçilir (kopan başta desen gelmez, renk gelir).
import { Vector2, Vector4 } from '../../vendor/three.module.js';
import { fp } from './state.js';
import { WIND_X, WIND_Z } from '../weather.js';

// Bütün birlik malzemelerinin ortak ortamı: gece, kar, ıslaklık, çamur (0..1)
const env = new Float32Array(4), U_ENV = { value: env };
const MUD = { spring: 0.75, summer: 0.4, autumn: 0.9, frost: 0.55, winter: 0.3 };
const SAL_M = 34, salan = new Vector4(), ruzgar = new Vector4(WIND_X, WIND_Z, 0.5, 0), U_SAL = { value: salan }, U_RUZ = { value: ruzgar };      // kameranın yeri, salınımın sınırı (m; 0 kapalı) · rüzgârın yönü, gücü, saat (sn)
function readEnv(renderer, scene, camera) {
  const e = fp.env, m = camera.matrixWorld.elements;
  salan.set(m[12], m[13], m[14], renderer.shadowMap.enabled ? SAL_M : 0);
  ruzgar.z = 0.25 + 0.95 * e.wind; ruzgar.w = fp.now / 1000 % 3600;
  env[0] = e.night; env[1] = e.snow; env[2] = e.rain; env[3] = Math.max(MUD[e.season] ?? 0.5, e.rain);
}

/** Yetenek altındaki birimlerin kendi ışıması. Yazan: vfx_isaret.js. v: birim başına (x, z, şiddet 0..1, tür × 2 + evre): tür 0 nara (omuz zırhı ve
 *  silah kor gibi ısınır), 1 sancak (ayaktan omuza yükselen altın ışık). n = 0 iken köşe başına tek karşılaştırmadır; ek çizim çağrısı yoktur */
export const SICAK_EN = 24, sicak = { n: { value: 0 }, t: { value: 0.1 }, v: { value: new Float32Array(SICAK_EN * 4) } };

// ---- Gövde ekleri: kemik başına paylar [öne ve yana yatma, omuz bakışı, baş bakışı, salınan kumaş]. Kemik sırası pakettekiyle aynıdır (asker.py AD, at.py AAD, kurt.py KEMIK).
// Atta yatma payı eksidir: boyun kendi ekleminden eğilir. Kumaş: 1'e kadar kuyruk ve örtü, eksi = pelerin (boyu yükseklikten).
const ikiz = (a, t) => a.map((k) => k + t);
const KOL = ['cl', 'omz', 'sh', 'el', 'tw', 'wr', 'esya', 'kalkan', 'hip', 'kn', 'an', 'toe'], ONB = ['fs', 'fe', 'fk', 'ff', 'fh', 'hh', 'hs', 'hk', 'hf', 'ht', 'oF', 'oB'], KURB = ['fs', 'fe', 'fk', 'ff', 'hh', 'hs', 'hk', 'hf', 'ku_'];
const INSAN = ['root', 'pelvis', 'spine', 'spine2', 'cape', 'neck', 'head', 'migfer', ...ikiz(KOL, 'R'), ...ikiz(KOL, 'L')];
const UST = [1, 0.28, 0, 0], BAS = [1, 0.28, 0.72, 0], KOL_EK = Object.fromEntries(KOL.slice(0, 8).flatMap((k) => [[k + 'R', UST], [k + 'L', UST]]));
const INSAN_EK = { pelvis: [0.15, 0, 0, 0], spine: [0.55, 0.12, 0, 0], spine2: UST, cape: [1, 0.28, 0, -1], neck: [1, 0.28, 0.35, 0], head: BAS, migfer: BAS, ...KOL_EK, kiris: UST, ok: UST, pel2: [1, 0.28, 0, -1], dizgin: UST };
// Eklem yerleri [x, y, z, kemik], modelin kendi ölçüsünde (m); boyun: ölçeği bulmak için boyun kesiğinin yüksekliği; pay: [yana yatma, bütün gövdenin yana yatması, bakış dengesi]
const AILE = [
  { kemik: [...INSAN, 'kiris', 'ok'], ek: INSAN_EK, bel: [0, 1.03, 0.005, 1], ense: [0, 1.455, 0.018, 3], at: [0, 0, 0, 0], boyun: 1.485, pay: [1, 0, 0.45], kuyruk: 99, tug: 1 },
  { kemik: [...INSAN, 'pel2', 'dizgin', 'at', 'ato', 'ata', 'b1', 'b2', 'kafa', 'k1', 'k2', 'k3', ...ikiz(ONB, 'R'), ...ikiz(ONB, 'L')], bel: [0, 1.03, 0.005, 1], ense: [0, 1.455, 0.018, 3], at: [0, 1.36, -0.46, 35], boyun: 1.485, pay: [0.45, 0.55, 0.45], kuyruk: 40, tug: 1,
    ek: { ...INSAN_EK, b1: [-0.4, 0, 0, 0], b2: [-0.5, 0, 0, 0], kafa: [-0.5, 0, 0, 0], k1: [0, 0, 0, 0.25], k2: [0, 0, 0, 0.6], k3: [0, 0, 0, 1], oFR: [0, 0, 0, 0.6], oFL: [0, 0, 0, 0.6], oBR: [0, 0, 0, 0.6], oBL: [0, 0, 0, 0.6] } },
  { kemik: ['ku', 'kuo', 'kua', 'n1', 'n2', 'bas', 'cene', 't1', 't2', 't3', ...ikiz(KURB, 'R'), ...ikiz(KURB, 'L')], bel: [0, 0.70, -0.33, 1], ense: [0, 0.885, -0.60, 4], at: [0, 0, 0, 0], boyun: 0.8, pay: [0.4, 0.6, 0.4], kuyruk: 7, tug: 0,
    ek: { n1: [0.35, 0.2, 0, 0], n2: [0.7, 0.4, 0, 0], bas: [0.7, 0.4, 0.6, 0], cene: [0.7, 0.4, 0.6, 0], ku_R: [0.7, 0.4, 0.6, 0], ku_L: [0.7, 0.4, 0.6, 0], t1: [0, 0, 0, 0.2], t2: [0, 0, 0, 0.5], t3: [0, 0, 0, 0.8] } },
];
const EK_N = 67;
/** Paketin kemik sayısından ailenin payları; tanınmayan iskelette hepsi 0 kalır, ekler etkisizdir */
function govdeEk(u, B, neckY) {
  const a = AILE.find((f) => f.kemik.length === B), pay = new Float32Array(EK_N * 4), k = a ? neckY / a.boyun : 1;
  const yer = (e) => new Vector4(e[0] * k, e[1] * k, e[2] * k, e[3]);
  if (a) a.kemik.forEach((ad, i) => pay.set(a.ek[ad] || [0, 0, 0, 0], i * 4));
  u.uEk = { value: pay }; u.uEkP = { value: a ? [yer(a.bel), yer(a.ense), yer(a.at)] : [new Vector4(), new Vector4(), new Vector4()] };
  u.uEkG = { value: a ? new Vector4(...a.pay, k) : new Vector4(0, 0, 0, 1) }; u.uEkS = { value: new Vector2(a ? a.kuyruk : 99, a ? a.tug : 0) };
  u.uSal = U_SAL; u.uRuz = U_RUZ;
}

// Sahibin takımı: [başlık, seyrek ikinci başlık, gövde, silah, kalkan] (anlamları piyade.py CESIT'te; üç türde de uyumlu birleşimler).
// Armalı üstlük (0): burunluk, kukuleta, siperli ya da demir şapka, kova. Ceket ve göğüslük (1): dövme miğfer, takke, demir şapka, açık yüzlü
const TAKIM = [[0, 2, 0, 0, 0], [0, 2, 1, 1, 1], [1, 0, 0, 0, 2], [2, 0, 1, 2, 1], [1, 2, 0, 2, 0], [2, 0, 1, 0, 1], [0, 1, 0, 1, 2], [0, 2, 1, 0, 0]];
const TAKIM_KOD = TAKIM.map((t) => t.reduce((s, v, i) => s | v << (i * 2), 0));

export const VERT_PARS = /* glsl */`
uniform int uSicN; uniform vec4 uSic[${SICAK_EN}]; varying vec3 vSic;      // şiddet, tür × 2 + evre, binicinin parçası mı (at değil)
vec2 sicakBu(vec2 w) {
  vec2 s = vec2(0.0);
  if (uSicN > 0) for (int i = 0; i < ${SICAK_EN}; i++) { if (i >= uSicN) break; vec2 d = uSic[i].xy - w; if (dot(d, d) < 0.03) s = uSic[i].zw; }
  return s;
}
attribute vec4 aPos, aNrm, aCol, i0, i1, i2, i3, i4;
uniform float uArmB; uniform float uDon;                                        // atın donu; eksi: birimin tohumundan
uniform sampler2D uBones; uniform float uExt;
uniform vec2 uHeadB; uniform vec3 uNeck, uHeadAt;          // baş kemikleri, boyun kesiği, kopan başın ortası (dinlenme uzayı)
#ifdef UNIT_SKIN
attribute vec4 aBnd, aWgt;
#endif
varying vec3 vUCol, vULoc, vULn; varying vec4 vUFx, vUMat; varying float vCut;
float uSeed, uTall, uCast; int uBone;
void boneRows(float fr, int b, out vec4 a, out vec4 c, out vec4 d) {
  ivec2 p = ivec2(b, int(fr));
  a = texelFetch(uBones, p, 0); c = texelFetch(uBones, p + ivec2(1, 0), 0); d = texelFetch(uBones, p + ivec2(2, 0), 0);
}
void pose(vec3 f, int b, out vec4 a, out vec4 c, out vec4 d) {
  boneRows(f.x, b, a, c, d);
  if (f.z > 0.0) { vec4 e, g, h; boneRows(f.y, b, e, g, h); a = mix(a, e, f.z); c = mix(c, g, f.z); d = mix(d, h, f.z); }
}
void blend(int b, out vec4 m0, out vec4 m1, out vec4 m2) {
  pose(i1.xyz, b, m0, m1, m2);
  if (i1.w > 0.0) { vec4 n0, n1, n2; pose(i2.xyz, b, n0, n1, n2); m0 = mix(m0, n0, i1.w); m1 = mix(m1, n1, i1.w); m2 = mix(m2, n2, i1.w); }
}
uniform vec4 uEk[${EK_N}], uEkP[3], uEkG, uSal, uRuz; uniform vec2 uEkS;      // paylar; bel, ense, at boynu; [yana, bütün gövde, bakış dengesi, ölçek]; kamera ve sınır; rüzgâr; [ilk kuyruk kemiği, tuğ var mı]
const int TAKIM[8] = int[8](${TAKIM_KOD.join(', ')});
vec2 ekDon(vec2 a, vec2 cs) { return vec2(a.x * cs.x + a.y * cs.y, a.y * cs.x - a.x * cs.y); }
vec3 ekYer(vec4 e) { vec4 a, b, c, p = vec4(e.xyz, 1.0); blend(int(e.w + 0.5) * 3, a, b, c); return vec3(dot(a, p), dot(b, p), dot(c, p)); }
vec2 ekAci(float a) { return vec2(cos(a), sin(a)); }

/** Kumaş, kuyruk, tuğ ve nefes. W: köşenin payları, r: dinlenme yeri (modelin kendi ölçüsünde, m), kod: zırh çeşidi, b: baskın kemik */
void salla(inout vec3 q, inout vec3 n, vec4 W, vec3 r, int kod, int b, vec4 m0, vec4 m1, vec4 m2, float gor) {
  vec3 D = vec3(0.0); float A = 0.0, t = 0.0, yan = 0.45, perde = 0.0;
  bool etek = kod > 7 && kod < 16 && r.y < 0.95 && r.y > 0.5;
  if (W.w < -0.01) { t = clamp((1.42 - r.y) / 0.95, 0.0, 1.0); A = -W.w * t * t * 0.085; D = vec3(0.0, 0.0, 1.0); perde = 1.0; }                    // pelerin
  else if (W.w > 0.01) {
    t = W.w; A = W.w * 0.055;
    if (float(b) > uEkS.x - 0.5 && float(b) < uEkS.x + 2.5) { D = vec3(1.0, 0.0, 0.0); yan = 0.0; perde = 0.8; }                                      // kuyruk
    else { t = clamp((1.20 - r.y) / 0.45, 0.0, 1.0); A *= t; D = vec3(sign(r.x) * smoothstep(0.04, 0.16, abs(r.x)), 0.0, 0.0); }                        // at örtüsünün eteği
  } else if (etek) { t = (0.95 - r.y) / 0.34; A = t * t * 0.022; D = vec3(r.x, 0.0, r.z) / max(length(r.xz), 0.05); }                                   // üstlüğün ucu
  else if (uEkS.y > 0.5 && W.z > 0.3 && r.z > 0.03) { t = smoothstep(0.20, 0.33, distance(r * uEkG.w, uHeadAt) / uEkG.w); A = t * 0.030; D = vec3(0.8, 0.0, 0.6); yan = 0.0; perde = 0.35; }      // tuğ
  if (A > 0.0002) {
    // Esinti dünyada yürür: yan yana duranların kumaşı aynı dalgayı sırayla alır. Koşu, tırıs ve yatma kumaşın kendi pozundan okunur
    float ruz = uRuz.z * (0.45 + 0.55 * sin(uRuz.w * 0.9 - dot(i0.xz, uRuz.xy) * 0.35)), hiz = min(1.0, abs(m2.y) * 1.5 + (abs(i4.x) + abs(i4.y)) * 1.6);
    float o = max(uSeed, 0.0) * 2.4 - dot(i0.xz, uRuz.xy) * 0.35, f1 = uRuz.w * 2.3 + o - t * 2.6 + r.x * 3.0, f2 = uRuz.w * 8.5 + o * 3.0 - t * 4.4 + r.x * 6.0;
    float g = A * gor * (0.28 * ruz + 1.05 * hiz), s = mix(sin(f1), sin(f2), hiz), e = g * (1.0 - yan) * mix(cos(f1) * 2.6, cos(f2) * 4.4, hiz);
    vec3 Dp = vec3(dot(m0.xyz, D), dot(m1.xyz, D), dot(m2.xyz, D)), Yp = vec3(m0.y, m1.y, m2.y);
    float si = sin(i0.w), ko = cos(i0.w); vec2 w = vec2(ko * uRuz.x - si * uRuz.y, si * uRuz.x + ko * uRuz.y);      // rüzgâr askerin kendi yönüne göre
    q += uEkG.w * (Dp * g * (yan + (1.0 - yan) * s) + vec3(w.x - i4.y * 1.5, 0.0, max(w.y, -0.12) + max(i4.x, 0.0)) * A * gor * perde * 0.55 * ruz);
    n -= Yp * dot(n, Dp) * e * 1.6;                          // dalganın yamacı ışığı da kırar
  }
  if (W.y > 0.2 && abs(r.x) < 0.21) {                        // nefes: göğüs kafesi, kollar yerinde kalır
    float g = smoothstep(1.05, 1.22, r.y) * smoothstep(1.46, 1.34, r.y) * smoothstep(0.21, 0.15, abs(r.x)) * gor;
    q += vec3(m0.y * 0.3 - m0.z, m1.y * 0.3 - m1.z, m2.y * 0.3 - m2.z) * g * 0.0045 * uEkG.w * (0.5 + 0.5 * sin(uRuz.w * 1.75 + uSeed * 6.3));
  }
}

/** Yatma, bakış ve sarsıntı (i4). Ayak yerinde kalır; bel üstü tek parça döner, silah ve kalkan elden kopmaz */
void egil(inout vec3 q, inout vec3 n, vec4 W, float at) {
  float x = i4.x - 0.16 * i4.w, y = i4.y * uEkG.x + 0.05 * i4.w * sin(i4.w * 21.0);      // sarsıntı sönerken evresi de kendisidir: 1'den 0'a üç titreyiş
  vec2 c;
  if (W.z > 0.001) {                                         // baş ensenin üstünde döner; gövde yatınca bakış ufukta kalır
    vec3 p = ekYer(uEkP[1]); q -= p;
    c = ekAci(W.z * i4.z); q.xz = ekDon(q.xz, c); n.xz = ekDon(n.xz, c);
    c = ekAci(W.z * (0.26 * i4.w - uEkG.z * i4.x)); q.yz = ekDon(q.yz, c); n.yz = ekDon(n.yz, c);
    q += p;
  }
  if (W.x > 0.001) {
    vec3 p = ekYer(uEkP[0]); q -= p;
    c = ekAci(W.y * i4.z); q.xz = ekDon(q.xz, c); n.xz = ekDon(n.xz, c);
    c = ekAci(W.x * x); q.yz = ekDon(q.yz, c); n.yz = ekDon(n.yz, c);
    c = ekAci(W.x * y); q.xy = ekDon(q.xy, c); n.xy = ekDon(n.xy, c);
    q += p;
  }
  if (at > 0.001) { vec3 p = ekYer(uEkP[2]); c = ekAci(at * x); q.yz = ekDon(q.yz - p.yz, c) + p.yz; n.yz = ekDon(n.yz, c); }      // atın boynu
  if (uEkG.y > 0.0) { c = ekAci(uEkG.y * i4.y); q.xy = ekDon(q.xy, c); n.xy = ekDon(n.xy, c); }                                     // at ve kurt dönüşe bütün gövdeyle yatar
}
float headBone(float b) { return abs(b - uHeadB.x) < 0.5 || abs(b - uHeadB.y) < 0.5 ? 1.0 : 0.0; }
void unitSkin(out vec3 pos, out vec3 nrm) {
  // Durum: tohum, darbe parlaması, kopma (0 yok, 1 başsız gövde, 2 yalnız baş)
  float code = i2.w, part = 0.0;
  if (code > 511.0) { part = code > 1023.0 ? 2.0 : 1.0; code -= part * 512.0; }
  else if (code < -0.5) { part = code < -2.5 ? 2.0 : 1.0; code += part * 2.0; }
  uCast = code;
  uSeed = code > 1.5 ? (floor(code) - 2.0) / 250.0 : -1.0;
  vec4 p = vec4(aPos.xyz * uExt, 1.0), m0, m1, m2;
  vec3 rest = p.xyz;
  uBone = int(aPos.w * 32767.0 + 0.5);
  int kod = uBone >> 8; uBone &= 255;                      // üst bitler: zırh çeşidi (art/gorsel/piyade.py CESIT); birimin giymediği parça çizilmez
  if (kod > 0) {
    int g = kod >> 3, k = TAKIM[int(fract(dot(i3.rgb, vec3(25.1, 5.3, 28.2))) * 7.999)];      // sekiz krallık renginin her biri başka satıra düşer
    int sec = g == 0 ? (fract(max(uSeed, 0.0) * 23.3 + 0.17) < 0.14 ? k >> 2 : k) & 3 : (k >> (g * 2 + 2)) & 3;      // başlık (~%14'ü ikincisini giyer) · gövde · silah · kalkan
    if ((((kod & 7) >> sec) & 1) == 0) { pos = i0.xyz; nrm = vec3(0.0, 1.0, 0.0); uTall = vCut = 0.0; return; }
  }
#ifdef UNIT_SKIN
  float head = 0.0;
  if (part > 0.0) head = smoothstep(0.30, 0.62, dot(aWgt, vec4(headBone(aBnd.x), headBone(aBnd.y), headBone(aBnd.z), headBone(aBnd.w))));
#else
  float head = part > 0.0 ? headBone(float(uBone)) : 0.0;
#endif
  vCut = 0.0;
  if (part > 1.5) {                                        // kopan baş: gövdenin köşeleri kesiğe çöker
    vCut = max(1.0 - head, 1.0 - smoothstep(0.0, 0.055, distance(rest, uNeck)));
    vec3 v = mix(uNeck, p.xyz, head) - uHeadAt;
    pos = v + 2.0 * cross(i1.xyz, cross(i1.xyz, v) + i1.w * v) + i0.xyz;
    nrm = head < 0.5 ? normalize(uNeck - uHeadAt) : aNrm.xyz;
    nrm += 2.0 * cross(i1.xyz, cross(i1.xyz, nrm) + i1.w * nrm);
    uTall = 0.6;
    return;
  }
#ifdef UNIT_SKIN
  m0 = m1 = m2 = vec4(0.0);
  for (int i = 0; i < 4; i++) {
    if (aWgt[i] < 0.004) break;                            // ağırlıklar büyükten küçüğe
    vec4 a, c, d; blend(int(aBnd[i] + 0.5) * 3, a, c, d); m0 += a * aWgt[i]; m1 += c * aWgt[i]; m2 += d * aWgt[i];
  }
#else
  blend(uBone * 3, m0, m1, m2);
#endif
  vec3 nr = aNrm.xyz;
  if (part > 0.5) {
    p.xyz = mix(p.xyz, uNeck, head); nr = mix(nr, vec3(0.0, 1.0, 0.0), head);
    float d = distance(rest, uNeck);
    vCut = max(head, 0.80 * (1.0 - smoothstep(0.03, 0.17, d)));      // kesik ve omuza yayılan kan
  }
  vec3 q = vec3(dot(m0, p), dot(m1, p), dot(m2, p)), n = vec3(dot(m0.xyz, nr), dot(m1.xyz, nr), dot(m2.xyz, nr));
  uTall = q.y;
  // Ekler. Hepsi 0 ve salınım kapalıyken köşe hiç değişmez
  bool ek = abs(i4.x) + abs(i4.y) + abs(i4.z) + abs(i4.w) > 1e-4;
  float gor = uSal.w > 0.0 && abs(i3.w - floor((i3.w + 2.0) * 0.25) * 4.0) > 0.01 ? smoothstep(uSal.w, uSal.w * 0.7, distance(i0.xyz, uSal.xyz)) : 0.0;      // kenar ışığı 0: ölü
  if (ek || gor > 0.0) {
    vec4 W = vec4(0.0); float at = 0.0;
#ifdef UNIT_SKIN
    for (int i = 0; i < 4; i++) { if (aWgt[i] < 0.004) break; vec4 e = uEk[int(aBnd[i] + 0.5)] * aWgt[i]; at -= min(e.x, 0.0); e.x = max(e.x, 0.0); W += e; }
    int bas = int(aBnd.x + 0.5);
#else
    int bas = uBone; W = uEk[bas]; at = max(-W.x, 0.0); W.x = max(W.x, 0.0);
#endif
    if (gor > 0.0) salla(q, n, W, rest / uEkG.w, kod, bas, m0, m1, m2, gor);
    if (ek) egil(q, n, W, at);
  }
  if (uSeed >= 0.0) q *= 1.0 + vec3(0.10, 0.085, 0.08) * fract(uSeed * vec3(3.77, 7.13, 5.31) + vec3(0.4, 0.1, 0.7));   // omuz, boy, gövde; hep ≥ 1: tohumsuz gölge ağı askerin dışına taşıp onu karartmasın
  float s = sin(i0.w), k = cos(i0.w);
  pos = vec3(k * q.x + s * q.z, q.y, k * q.z - s * q.x) + i0.xyz;
  nrm = vec3(k * n.x + s * n.z, n.y, k * n.z - s * n.x);
}
#include <common>`;

// Pürüz kodu → sınıf (export_units.py SINIF): zincir .50 (metal) · at tüyü .55 · deri .62 · kıl .70 · ahşap .74 · kurt kürkü .80 · kumaş .86
const CLASS = /* glsl */`
#define UIS(r, v) (abs((r) - (v)) < 0.012)
// Atın donu: modelin rengi dorudur; z'ye göre doru, al, yağız ya da kır. m: köşenin renk alma payı (akıtma, seki, koyu uçlar almaz)
vec3 uCoat(vec3 c, float z, float m) {
  vec3 k = z < 0.34 ? vec3(1.0) : z < 0.56 ? vec3(1.75, 1.55, 1.35) : z < 0.78 ? vec3(0.15, 0.28, 0.55) : vec3(2.5, 5.7, 12.4);
  return c * mix(vec3(1.0), k, m);
}
`;

/** Oyuncu rengi → boyanmış yün: doğrusal renk kısılır, biraz solar (saf ekran rengi kumaşta fosforlu görünür) */
export function clothTone(c, out = c) {
  const l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, k = Math.min(1, 0.36 / Math.max(c.r, c.g, c.b, 0.001));
  const r = (c.r * 0.88 + l * 0.12) * k, g = (c.g * 0.88 + l * 0.12) * k, b = (c.b * 0.88 + l * 0.12) * k;
  out.r = r; out.g = g; out.b = b;
  return out;
}

// Arma bölünmesi: takım kumaşında oyuncu sırasına göre desen; renkleri ayıramayan oyuncu desenden tanır.
// 0 düz · 1 dörtlü · 2 dikey ikili · 3 çapraz · 4 dikey şerit · 5 yatay şerit · 6 çatı · 7 dama.  uArms: [göğüs yüksekliği, şerit sıklığı, at örtüsünün orta yüksekliği, ilk at kemiği] [kalkanın ortası, yarıçapı]
export const ARMS = /* glsl */`
uniform vec4 uArms[2];
float uSide(float v) { float w = max(fwidth(v), 1e-5); return clamp(v / w + 0.5, 0.0, 1.0); }
float uBand(float v) { float f = abs(fract(v) - 0.5) - 0.25, w = max(fwidth(v), 1e-5); return mix(clamp(f / w + 0.5, 0.0, 1.0), 0.5, smoothstep(0.35, 0.8, w)); }
float uArm(vec3 p, vec3 n, float id, bool at) {
  if (id < 0.5) return 0.0;
  bool sh = !at && distance(p, uArms[1].xyz) < uArms[1].w;
  vec3 e = p - (sh ? uArms[1].xyz : vec3(0.0, at ? uArms[0].z : uArms[0].x, 0.0));
  vec2 q = abs(n.x) > abs(n.z) ? e.zy : e.xy;
  float s = sh ? 9.0 : at ? uArms[0].y * 0.62 : uArms[0].y;                         // şerit sıklığı: 1/m
  if (id < 1.5) return abs(uSide(q.x) - uSide(q.y));
  if (id < 2.5) return uSide(q.x);
  if (id < 3.5) return uSide(q.x + q.y);
  if (id < 4.5) return uBand(q.x * s);
  if (id < 5.5) return uBand(q.y * s);
  if (id < 6.5) return uBand((q.y + abs(q.x)) * s);
  return abs(uBand(q.x * s) - uBand(q.y * s));
}`;
const ARMS_VERT = /* glsl */`
float uPid = floor((i3.w + 2.0) * 0.25), uRimV = i3.w - uPid * 4.0;      // i3.w: kenar ışığı + 4 × desen
float uPk = dot(i3.rgb, vec3(0.2126, 0.7152, 0.0722)) > 0.045 ? 0.36 : 2.6;      // ikinci ton: açık renkte koyusu, koyu renkte açığı
`;

// Takım kumaşı (maske = aNrm.w'nin eksi işareti): dokunun açıklığı × sahip rengi
export const VERT_COLOR = ARMS_VERT + /* glsl */`
vec3 uPos, objectNormal; unitSkin(uPos, objectNormal);
vec3 uc = mix(pow((aCol.rgb + 0.055) / 1.055, vec3(2.4)), aCol.rgb / 12.92, vec3(lessThan(aCol.rgb, vec3(0.04045))));
{
  float r = abs(aNrm.w), team = aNrm.w < 0.0 ? 1.0 : 0.0, l = dot(uc, vec3(0.2126, 0.7152, 0.0722));
  if (team > 0.5) { float k = l / 0.121; uc = i3.rgb * 1.4 * k / (1.0 + 0.4 * k); }      // açık boya (kalkan) fosforlu olmasın
  if (uSeed >= 0.0) {
    vec3 h = fract(uSeed * vec3(11.3, 17.9, 29.7) + UNIT_PART * vec3(0.377, 0.0, 0.0));     // x: parça parça (tüy, pelerin, kalkan ayrı ton)
    if (UIS(r, 0.86)) {                                    // kumaş: güneşte solmuş ya da yeni boyanmış
      uc *= 0.90 + 0.16 * h.x;
      uc = mix(uc, vec3(dot(uc, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.08, 1.0, 0.9), 0.08 * h.y);
    } else if (UIS(r, 0.62) || UIS(r, 0.74)) uc *= mix(vec3(0.85, 0.80, 0.72), vec3(1.09, 1.00, 0.90), h.y);
    else if (UIS(r, 0.70)) uc *= h.y < 0.4 ? vec3(0.75) : h.y < 0.65 ? vec3(1.7, 1.25, 0.9) : h.y < 0.88 ? vec3(2.6, 2.3, 1.9) : vec3(3.6, 4.6, 6.6);   // sakal: koyu, kızıl, kumral, kır
    else if (UIS(r, 0.55)) uc = uCoat(uc, uDon < 0.0 ? h.z : uDon, 1.0);
    else if (aCol.w > 0.5) uc *= 0.90 + 0.10 * h.y;
  }
  vUCol = uc; vUMat = vec4(r, aCol.w, team, max(uSeed, 0.0));
  vUFx = vec4(uCast > 1.5 ? fract(uCast) / 0.99 : uCast, uRimV, uTall, team > 0.5 ? (uPid + 0.1 * uPk) * (float(uBone) < uArmB ? 1.0 : -1.0) : 0.0);
  vULoc = aPos.xyz * uExt; vULn = aNrm.xyz; vSic = vec3(sicakBu(i0.xz), float(uBone) < uArmB ? 1.0 : 0.0);
}`;

const FRAG_PARS = /* glsl */`
varying vec3 vUCol, vULoc, vULn; varying vec4 vUFx, vUMat; varying float vCut; varying vec3 vSic;
uniform vec4 uEnvU; uniform float uSicT;                                        // gece, kar, ıslaklık, çamur
${ARMS}
float uTone(vec3 p, vec3 n, float w) { bool at = w < 0.0; w = abs(w); return w < 0.99 ? 1.0 : mix(1.0, fract(w) * 10.0, uArm(p, n, floor(w), at)); }      // w: desen + 0.1 × ikinci ton; eksi: at örtüsü
float uHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float uNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(uHash(i), uHash(i + vec3(1, 0, 0)), f.x), mix(uHash(i + vec3(0, 1, 0)), uHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(uHash(i + vec3(0, 0, 1)), uHash(i + vec3(1, 0, 1)), f.x), mix(uHash(i + vec3(0, 1, 1)), uHash(i + vec3(1)), f.x), f.y), f.z);
}
#include <common>`;

// Renk + pürüz + metallik + yakın kabartma yüksekliği (uH, metre)
const FRAG_COLOR = /* glsl */`
vec3 uGn = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
float uDist = length(vViewPosition), uRgh = vUMat.x, uMet = vUMat.y, uH = 0.0;
{
  vec3 c = min(vUCol * uTone(vULoc, vULn, vUFx.w) * (1.0 + 0.32 * uMet), vec3(0.96)), w3 = fwidth(vULoc), at = vULoc + vUMat.w * 7.0;
  float px = max(w3.x, max(w3.y, w3.z)), near = 1.0 - smoothstep(6.0, 12.0, uDist), spot = 0.5, n = 0.5;
  if (uDist < 30.0) spot = uNoise(at * 21.0);
  if (near > 0.0) {
    vec3 an = abs(vULn);
    vec2 uv = an.y > max(an.x, an.z) ? vULoc.xz : an.x > an.z ? vULoc.zy : vULoc.xy;
    float fine = near * smoothstep(0.010, 0.003, px);
    n = uNoise(at * 95.0);
    if (uMet > 0.6) {
      if (UIS(uRgh, 0.50)) {                               // zincir zırh: kaydırmalı halka sıraları
        vec2 q = uv * 66.0; q.x += 0.5 * mod(floor(q.y), 2.0); q = fract(q) - 0.5;
        float k = near * smoothstep(0.008, 0.0035, px), ring = 1.0 - smoothstep(0.08, 0.20, abs(length(q) - 0.33));
        c *= mix(0.80, 0.34 + 0.92 * ring, k);
        uH = ring * 0.0022 * k;
      } else {                                             // levha: sığ dövme izi, kararma lekesi, ince çizik
        float worn = smoothstep(0.52, 0.86, spot), cut = smoothstep(0.80, 0.90, uNoise(vec3((uv.x + uv.y) * 55.0, (uv.y - uv.x * 0.6) * 420.0, vUMat.w * 90.0)));
        c *= 1.0 - 0.26 * worn * near;
        uRgh += (0.16 * worn + 0.10 * (n - 0.5)) * near + 0.07 * cut * fine;
        c *= 1.0 + 0.08 * cut * fine;
        uH = spot * 0.0030 * near + n * 0.00025 * fine;
      }
    } else if (UIS(uRgh, 0.86)) {                          // kumaş: uzun kıvrımlar + dokuma
      uH = uNoise(vec3(at.x * 34.0, at.y * 7.0, at.z * 34.0)) * 0.0075 * near;
      vec2 t = sin(uv * 720.0);
      c *= 1.0 + (0.04 * t.x * t.y + 0.16 * (spot - 0.5)) * fine;
    } else if (UIS(uRgh, 0.62) || UIS(uRgh, 0.74)) {       // deri, ahşap
      c *= 1.0 + (0.42 * (n - 0.5) + 0.30 * (spot - 0.5)) * near;
      uH = n * 0.0007 * fine;
      uRgh += 0.18 * (spot - 0.5) * near;
    } else if (UIS(uRgh, 0.55) || UIS(uRgh, 0.70)) {       // at tüyü, sakal: taranmış kıl
      float h = uNoise(vec3(at.x * 210.0, at.y * 34.0, at.z * 210.0));
      c *= 1.0 + 0.34 * (h - 0.5) * fine;
      uH = h * 0.0006 * fine;
    } else if (UIS(uRgh, 0.80)) c *= (1.0 + 0.5 * (uNoise(at * vec3(190.0, 190.0, 38.0)) - 0.5) * fine);      // kurt kürkü
    else c *= 1.0 + 0.08 * (n - 0.5) * fine;
  }
  // Yağmur koyulaştırır ve parlatır; çamur ayaktan yukarı tırmanır; kar yukarı bakan yüzeyde birikir
  float wet = uEnvU.z, who = 0.66 + 0.24 * fract(vUMat.w * 23.7), up = dot(uGn, viewMatrix[1].xyz);
  c *= 1.0 - 0.24 * wet * (1.0 - uMet);
  uRgh = mix(uRgh, uRgh * 0.55, wet * (1.0 - uMet) * 0.8);
  float mud = uEnvU.w * who * smoothstep(0.30, 0.0, vUFx.z + (spot - 0.5) * 0.30) * 0.85;
  c = mix(c, vec3(0.085, 0.060, 0.038) * (0.7 + 0.6 * spot), mud); uMet *= 1.0 - 0.9 * mud; uRgh = mix(uRgh, 0.88 - 0.35 * wet, mud);
  float snow = uEnvU.y * who * max(smoothstep(0.62, 0.86, up + (spot - 0.5) * 0.5 + (n - 0.5) * 0.45), smoothstep(0.09, 0.0, vUFx.z + (spot - 0.5) * 0.08)) * 0.88;
  c = mix(c, vec3(0.74, 0.79, 0.86), snow); uMet *= 1.0 - snow; uRgh = mix(uRgh, 0.86, snow);
  if (vCut > 0.01) {                                       // kesik yüzü ve çevresindeki kan
    float g = smoothstep(0.42, 0.60, vCut + 0.34 * (uNoise(vULoc * 46.0) - 0.5));
    c = mix(c, vec3(0.115, 0.0055, 0.0042) * (0.6 + 0.8 * uNoise(vULoc * 120.0)), g); uMet *= 1.0 - g; uRgh = mix(uRgh, 0.22, g);
  }
  diffuseColor.rgb = c;
}`;

// Dokulu piyade: renk, takım payı, pürüz ve metal dokudan; hava koşulları uzak ağla aynı
const VERT_SKIN = ARMS_VERT + /* glsl */`
vec3 uPos, objectNormal; unitSkin(uPos, objectNormal);
vUCol = i3.rgb; vUMat = vec4(0.0, aNrm.w, uDon < 0.0 ? fract(max(uSeed, 0.0) * 29.7) : uDon, max(uSeed, 0.0));
vUFx = vec4(uCast > 1.5 ? fract(uCast) / 0.99 : uCast, uRimV, uTall, (uPid + 0.1 * uPk) * (aBnd.x < uArmB ? 1.0 : -1.0));
vULoc = aPos.xyz * uExt; vULn = aNrm.xyz; vSic = vec3(sicakBu(i0.xz), aBnd.x < uArmB ? 1.0 : 0.0);`;
const FRAG_SKIN = /* glsl */`
vec3 uGn = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
float uDist = length(vViewPosition), uTm = texture2D(uTeam, vMapUv).r;
#ifdef UNIT_FUR
if (uTm < 0.42) discard;                                   // kürk kartı: teller arası boş
uTm = 0.0;
#endif
vec3 uOrm = texture2D(roughnessMap, vRoughnessMapUv).rgb;
float uRgh = uOrm.g, uMet = uOrm.b;
{
  uTm *= uTm * 1.6;
  vec3 h = fract(vUMat.w * vec3(11.3, 17.9, 29.7)), c = uCoat(diffuseColor.rgb, vUMat.z, vUMat.y), at = vULoc + vUMat.w * 7.0;
  c *= vUMat.w > 0.0 ? mix(mix(vec3(0.91, 0.87, 0.81), vec3(1.05, 1.00, 0.93), h.y), vec3(0.93 + 0.08 * h.y), uMet) : vec3(1.0);
  if (uTm > 0.004) c += vUCol * uTm * uTone(vULoc, vULn, vUFx.w) * (0.91 + 0.12 * h.x);
  c = min(c * (1.0 + 0.32 * uMet), vec3(0.96));
  float spot = uDist < 30.0 ? uNoise(at * 21.0) : 0.5, n = uDist < 12.0 ? uNoise(at * 95.0) : 0.5;
  float wet = uEnvU.z, who = 0.66 + 0.24 * fract(vUMat.w * 23.7), up = dot(uGn, viewMatrix[1].xyz);
  c *= 1.0 - 0.24 * wet * (1.0 - uMet);
  uRgh = mix(uRgh, uRgh * 0.55, wet * (1.0 - uMet) * 0.8);
  float mud = uEnvU.w * who * smoothstep(0.30, 0.0, vUFx.z + (spot - 0.5) * 0.30) * 0.85;
  c = mix(c, vec3(0.085, 0.060, 0.038) * (0.7 + 0.6 * spot), mud); uMet *= 1.0 - 0.9 * mud; uRgh = mix(uRgh, 0.88 - 0.35 * wet, mud);
  float snow = uEnvU.y * who * max(smoothstep(0.62, 0.86, up + (spot - 0.5) * 0.5 + (n - 0.5) * 0.45), smoothstep(0.09, 0.0, vUFx.z + (spot - 0.5) * 0.08)) * 0.88;
  c = mix(c, vec3(0.74, 0.79, 0.86), snow); uMet *= 1.0 - snow; uRgh = mix(uRgh, 0.86, snow);
  if (vCut > 0.01) {                                       // kesik yüzü ve çevresindeki kan
    float g = smoothstep(0.42, 0.60, vCut + 0.34 * (uNoise(vULoc * 46.0) - 0.5));
    c = mix(c, vec3(0.115, 0.0055, 0.0042) * (0.6 + 0.8 * uNoise(vULoc * 120.0)), g); uMet *= 1.0 - g; uRgh = mix(uRgh, 0.22, g);
  }
  uTm = min(1.0, uTm);
  diffuseColor.rgb = c;
}`;

// uH'nin ekran türevinden normal (dokusuz kabartma)
const FRAG_BUMP = /* glsl */`
#include <normal_fragment_maps>
{
  vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition), r1 = cross(dy, normal), r2 = cross(normal, dx);
  float det = dot(dx, r1) * faceDirection;
  vec3 g = sign(det) * (dFdx(uH) * r1 + dFdy(uH) * r2) * faceDirection;
  vec3 bent = abs(det) * normal - g;
  if (dot(bent, bent) > 1e-24) normal = normalize(bent);
}`;

export const FRAG_RIM = /* glsl */`
#include <emissivemap_fragment>
{
  float facing = clamp(dot(uGn, normalize(vViewPosition)), 0.0, 1.0), rim = 1.0 - facing, night = uEnvU.x;
  bool wild = abs(vUFx.y + 0.4) < 0.01;                    // kurt: kızıl çizgi kürkü boyamasın
  vec3 rc = wild ? vec3(0.42, 0.40, 0.42) : vUFx.y < 0.0 ? vec3(1.0, 0.07, 0.03) : vec3(0.1, 0.5, 1.0);
  // Dost/düşman kenarı: yakında silah ve zırh okunsun diye ince, uzakta ve gece belirgin
  float k = mix(mix(0.05, 0.20, night) * (1.0 - 0.45 * uMet), 0.95, smoothstep(6.0, 40.0, uDist));
  k *= mix(0.25 + 0.75 * smoothstep(0.0, 0.10, dot(diffuseColor.rgb, vec3(0.33))), 1.0, smoothstep(8.0, 25.0, uDist));      // yakında kara yele ve kürk kızarmasın
  totalEmissiveRadiance += rc * abs(vUFx.y) * rim * rim * rim * k;
  totalEmissiveRadiance += diffuseColor.rgb * uMet * vec3(0.016, 0.021, 0.030) * night;     // ay ışığının zırhtaki dolgusu: gövde kapkara kalmaz
  totalEmissiveRadiance += diffuseColor.rgb * vUMat.z * (0.03 + 0.12 * night);        // sahip rengi gölgede ve gece de seçilir
  if (UIS(vUMat.x, 0.86)) totalEmissiveRadiance += diffuseColor.rgb * rim * rim * 0.10 * (1.0 - 0.7 * night);   // kumaş tüyü
  totalEmissiveRadiance += vec3(1.0, 0.8, 0.58) * vUFx.x * (0.16 + 0.6 * rim);
  if (vSic.x > 0.004) {                                    // yetenek altında: dıştan boyanmaz, gövdenin kendisi ısınır
    float h = vUFx.z, sif = step(2.0, vSic.y), ev = vSic.y - 2.0 * sif, r1 = rim * rim * (3.0 - 2.0 * rim); vec3 L = vULoc, isik;
    if (sif < 0.5) {
      // Nara: omuz zırhı ve silahın ağzı, ocaktan yeni çıkmış demir. Yer dinlenme duruşundan bulunur: kalkan kol, sallanan kılıç koru taşır
      float tel = uNoise(vec3(L.x * 26.0, L.y * 26.0 - uSicT * 5.0, L.z * 26.0)) * 0.6 + uNoise(vec3(L.x * 58.0, L.y * 58.0 - uSicT * 13.0, L.z * 58.0)) * 0.4;
      float omuz = smoothstep(0.69, 0.79, L.y) * smoothstep(0.94, 0.87, L.y) * smoothstep(0.055, 0.105, abs(L.x)) * smoothstep(0.13, 0.08, abs(L.z)), agiz = smoothstep(0.255, 0.285, L.x) * smoothstep(-0.09, -0.24, L.z) * smoothstep(0.25, 0.6, uMet);
      float t = clamp(max(omuz * (0.50 + 0.30 * uMet) * smoothstep(0.26, 0.62, tel + 0.10 * r1), agiz * (0.62 + 0.45 * tel)) + 0.16 * uMet * r1 * smoothstep(0.45, 0.70, L.y), 0.0, 1.0) * vSic.z;
      isik = t * (vec3(0.95, 0.105, 0.010) + t * (vec3(1.05, 0.40, 0.045) + t * vec3(0.30, 0.42, 0.16)));
    } else {
      // Sancak: ayaktan omuza geniş bir altın ışık kuşağı tırmanır, geçtiği yer ılık kalıp söner. Işık yerden vurur: alta bakan yüzey daha çok alır; yüz açık kalır
      float c = ev * 1.75 - 0.30, d = h - c + (uNoise(vec3(L.x * 7.0, h * 5.0, L.z * 7.0)) - 0.5) * 0.30, on = smoothstep(0.17, -0.03, d), iz = on * exp(min(d, 0.0) * 2.6) * smoothstep(1.0, 0.86, ev), alt = 0.62 - 0.38 * dot(uGn, viewMatrix[1].xyz);
      float kus = iz * (0.42 + 0.85 * r1) + 0.13 * (0.5 + r1), yuz = 1.0 - 0.72 * smoothstep(0.86, 0.92, L.y) * smoothstep(1.04, 0.98, L.y) * vSic.z;
      isik = vec3(1.0, 0.49, 0.115) * kus * alt * yuz * (0.42 + 1.15 * diffuseColor.rgb + 0.30 * uMet);
    }
    totalEmissiveRadiance += isik * vSic.x;
  }
}`;

const RIM_SKIN = FRAG_RIM.replace('vUMat.z * (0.03', 'uTm * (0.03').replace('UIS(vUMat.x, 0.86)', 'uTm > 0.3');

/** skin: dokulu piyade { head: [baş, miğfer kemiği], neck, headAt, maps (yalnız yakın ağda: { team }) } */
export function patch(mat, bones, ext, lit, skin = null) {
  const near = !!skin?.maps;
  mat.boneTex = bones;           // prewarm dokuyu buradan bulur
  if (near) mat.teamTex = skin.maps.team;
  mat.onBeforeCompile = (s) => {
    s.uniforms.uBones = { value: bones };
    s.uniforms.uExt = { value: ext };
    s.uniforms.uHeadB = { value: skin ? skin.head : [-9, -9] };
    s.uniforms.uNeck = { value: skin ? skin.neck : [0, 0, 0] };
    s.uniforms.uHeadAt = { value: skin ? skin.headAt : [0, 0, 0] };
    s.uniforms.uDon = { value: skin?.don ?? -1 };
    govdeEk(s.uniforms, bones.image.width / 3, skin ? skin.neck[1] : 0);
    s.uniforms.uSicN = sicak.n; s.uniforms.uSicT = sicak.t; s.uniforms.uSic = sicak.v;
    s.uniforms.uArmB = { value: skin?.arms ? skin.arms[0].w : 999 };
    const fur = near && skin.fur ? '#define UNIT_FUR\n' : '';
    s.vertexShader = (near ? '#define UNIT_SKIN\n' : '') + `#define UNIT_PART ${skin ? '0.0' : 'float(uBone)'}\n` + s.vertexShader.replace('#include <common>', VERT_PARS);
    if (lit) {
      s.uniforms.uEnvU = U_ENV;
      s.uniforms.uArms = { value: skin?.arms || [new Vector4(0.7, 6, 0, 0), new Vector4(0, 0, 0, 0)] };
      if (near) s.uniforms.uTeam = { value: skin.maps.team };
      s.vertexShader = '#undef FLAT_SHADED\n' + CLASS + s.vertexShader.replace('#include <beginnormal_vertex>', near ? VERT_SKIN : VERT_COLOR).replace('#include <begin_vertex>', 'vec3 transformed = uPos;');
      s.fragmentShader = fur + '#undef FLAT_SHADED\n' + CLASS + s.fragmentShader
        .replace('#include <common>', (near ? 'uniform sampler2D uTeam;' : '') + FRAG_PARS)
        .replace('#include <color_fragment>', near ? FRAG_SKIN : FRAG_COLOR)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(uRgh, 0.24, 1.0);')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = uMet * 0.76;')     // yere bakan levha büsbütün kararmasın
        .replace('#include <normal_fragment_maps>', near ? '#include <normal_fragment_maps>' : FRAG_BUMP)
        .replace('#include <emissivemap_fragment>', near ? RIM_SKIN : FRAG_RIM);
    } else s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed, uN; unitSkin(transformed, uN);');
  };
  if (lit) mat.onBeforeRender = readEnv;
  const key = `${lit ? 'fpUnit' : 'fpUnitDepth'}${near ? (skin.fur ? 'Fur' : 'Skin') : skin ? 'Foot' : ''}`;
  mat.customProgramCacheKey = () => key;
  return mat;
}

// Yer gölgesi: yakında ince dayanak karartısı, gerçek gölgenin bittiği yerde tam gölge
export const BLOB_VERT = /* glsl */`
attribute vec4 i0, i1; varying vec2 vP; varying vec4 vC;
void main() { vP = position.xz; vC = i1; gl_Position = projectionMatrix * viewMatrix * vec4(position * i0.w + i0.xyz, 1.0); }`;
export const BLOB_FRAG = /* glsl */`
varying vec2 vP; varying vec4 vC;
void main() { float d = dot(vP, vP); if (d > 1.0) discard; gl_FragColor = vec4(vC.rgb, vC.a * (1.0 - d) * (1.0 - d)); }`;

// Kameraya dönen levhalar: kind 0 can çubuğu, 1 düşman flaması (uzakta), 2 ad levhası
export const PLATE_VERT = /* glsl */`
attribute vec4 i0, i1, i2; varying vec2 vQ; varying vec4 vA, vC; varying float vK;
void main() {
  vQ = position.xy; vA = i1; vC = i2; vK = i0.w;
  vec4 v = viewMatrix * vec4(i0.xyz, 1.0);
  float k = 0.3 - v.z * 0.075;                    // ekrandaki boyu uzaklıkla az değişir
  v.xy += position.xy * i1.xy * k + vec2(0.0, i0.w > 1.5 ? i1.y * 1.5 * k : 0.0);
  gl_Position = projectionMatrix * v;
}`;
export const PLATE_FRAG = /* glsl */`
uniform sampler2D names; varying vec2 vQ; varying vec4 vA, vC; varying float vK;
void main() {
  if (vK > 1.5) {
    vec4 t = texture2D(names, vec2(vQ.x * 0.5 + 0.5, (vA.z + 0.5 - vQ.y * 0.5) / 8.0));
    if (t.a < 0.02) discard;
    gl_FragColor = vec4(pow(t.rgb / max(t.a, 0.001), vec3(2.2)), t.a * vC.a);
    return;
  }
  vec2 px = fwidth(vQ);
  if (vK > 0.5) {                                 // aşağı bakan küçük ok ucu
    float e = 1.0 - abs(vQ.x) - (0.5 - vQ.y * 0.5) , w = max(px.x, px.y);
    float a = smoothstep(0.0, w * 1.5, e), core = smoothstep(0.2, 0.2 + w * 1.5, e);
    if (a < 0.01) discard;
    gl_FragColor = vec4(mix(vec3(0.015), vC.rgb, core), a * vC.a);
    return;
  }
  vec2 b = (vec2(1.0) - abs(vQ)) / px;            // kenara piksel uzaklığı
  float edge = min(b.x, b.y), x = vQ.x * 0.5 + 0.5;
  vec3 c = vec3(0.012, 0.014, 0.018);
  if (edge > 1.5) c = x < vA.z ? vC.rgb * (0.75 + 0.35 * step(0.0, vQ.y)) : x < vA.w ? vec3(0.95, 0.85, 0.6) : vec3(0.04, 0.045, 0.055);
  gl_FragColor = vec4(c, vC.a * clamp(edge, 0.0, 1.0) * (edge > 1.5 ? 1.0 : 0.8));
}`;
