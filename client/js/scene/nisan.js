// Kuşbakışında yetenek nişanı: basılı yeteneğin nereye, kime, ne yapacağı. Düz çizgi yok: her işaret ışık alan bir nesne ya da yerde bir izdir (kabartma.js, art/fx/kab_nisan.py).
//   mızrak  – ortası kor yarık yol (gerçek en), içinde akan çelik uçlar, durduğu yerde yarılmış toprak (gerçek yarıçap); atılınca vuruşa kadar ısınır, mızrak geçtikçe yanar
//   yarma   – çiğnenmiş toprak yol, içinde akan hücum okları, komutanın varacağı yerde at başlı madalyon ve tuğ
//   boru    – sesi duyan askerin ayağında boru damgası, öbek başına bir flama ve ok akını, hedefte krallık sancağı ya da kızgın mühür
//   kıyamet – yerden fırlamış kaya dişleri ve aralarındaki kor yatakları: iki aralıklı halka, ortada yarılmış toprak
//   anlık   – düğmenin üstüne gelince (store.abilityHint) etki alanı ve etkilenecekler. Sınır yeteneğin kendi nesnesidir: duvar = saplı kalkanlar, nara = savrulan toprak, sancak = kandiller, boru = kazıklar
// Vurulacak düşman kızgın mühürle, yapı çatısının üstünde asılı damgayla, yarar görecek dost tunç damgayla işaretlenir; künye kaç kişi olduğunu yazar.
// İmleç yokken (ipucu, telefon) mızrak ve yarma en çok düşman vuran yönü örnek gösterir, künye o atışın vuracağını sayar; vurulacak kimse yoksa yol sağa sola salınır: yönü oyuncu seçer. Boru en yakın düşmanı gösterir.
// combat.js → kit kurar; sil() kare başında, ciz(dt) kare sonunda (birimlerin yeni yeri belli olduktan sonra) çağrılır. Karede bellek ayırmaz.
import { store, IS_MOBILE } from '../store.js';
import { LX, LY } from '../fp/coords.js';
import { WORLD_SCALE } from './base.js';
import { KAB, KabGfx, kabIsik, kabSayfa, MX, MY } from './kabartma.js';
import { ETKI, SUREN } from '../etki.js';

const S = WORLD_SCALE, TAU = Math.PI * 2, KOK2 = Math.SQRT1_2;
const AC = 0.17, KAPAN = 0.13, ATIS = 0.15, GECIS = 0.10;  // açılış, vazgeçme, atışa dönüşme, başka yeteneğe geçerken eskinin sönmesi (sn)
const UCUS = 0.095;                                       // mızrağın elden yere uçuşu (yetenekfx.js ile aynı)
const ISARET = 72, OBEK = 10;                             // aynı anda en çok işaretli birim ve yapı; flama taşıyan öbek
const KOR = 8, OK = 9;                                    // bu katmanın kendi biçimleri: ısısı akan kor, üstünden ışık geçen dövme ok
const PARILTI = 0.85;                                     // okların üstünden geçen ışığın gücü
const YONLER = 72, ARA = 0.3;                              // örnek yol: bakılan yön sayısı, yeniden arama aralığı (sn)
const TAS = 28;                                           // menzil çevresindeki kazık sayısı
const ASILI_B = 0.70;                                     // askerin üstünde asılı damganın boyu
const DUSMAN = 0, YAPI = 1, DOST = 2;                     // işaret türleri
const OLASI = 0.62;                                       // işaretin gücü: menzilde ama örnek yolun vurmadığı düşman
/** Dönemli şeritler (kab_nisan.py): dönem, resmin baştaki payı, gerçek yarı en (m) */
const SERIT = { oluk: [3, 0.3, 0.9], toprak: [4, 0.3, 1.62] };
const DAMGA = { warcry: 'd_nara', shieldwall: 'd_duvar', banner: 'd_sifa', rally: 'd_boru' };
const PARCA = ['uc', 'ok', 'okcuk', 'oluk', 'toprak', 'dis', 'yatak', 'yarik', 'muhur', 'pence', 'asili', 'kazik', 'centik', 'dilim', 'kalkan', 'kandil', 'damga', 'alem', 'flama', 'sancak', 'tumsek', 'rozet', 's_kilic', 's_ordu', 'd_duvar', 'd_nara', 'd_sifa', 'd_boru', 'r0', 'r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8', 'r9'];
/** Kalkanın kareleri arasındaki sınırlar: yüzün kameradan sapması, derece (kab_nisan.py → AC) */
const YUZ = [12, 35, 56, 90, 125, 147, 169];
/** Komutanın nişan karesinde (throw klibi, bekleme) mızrağın ucu ve dibi, kare pikseli: yüz → [uç x, y, dip x, y] */
const MIZRAK = { front: [224, 214, 377, 134], back: [239, 121, 397, 259], side: [202, 166, 424, 194] };
const calm = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

// KOR: yarığın ısısı nefes alır, p > 0 ise yol boyunca ileri akar; çevresindeki toprağı aydınlatır. OK: krallık renkli mine, üstünden yol yönünde ışık geçer
export const EK = { ad: 'Nisan', glsl: `if (bicim < 9.5) {
    vec4 t = doku(vUv), n = nrm(vUv); vec3 r = t.rgb / max(t.a, 0.004), s; float al = t.a, hale = 0.0;
    vec2 yer = vYer.xy * vec2(0.014731, 0.020833);
    if (bicim < 8.5) {
      float h = max(0.0, n.w - 1.0), met = min(n.w, 1.0) * (1.0 - smoothstep(0.94, 1.03, n.w));
      float dalga = pow(0.5 + 0.5 * sin(dot(yer, vEks.xy) * 1.55 - zaman * 10.0), 3.0);
      float g = isi * (0.68 + 0.58 * gurultu(yer * 2.7 + vec2(zaman * 1.2, -zaman * 0.9))) * mix(0.30, 1.12, smoothstep(0.22, 0.66, gurultu(yer * 0.62 + 7.3))) * (1.0 + vAyar.z * (dalga * 1.7 - 0.45));
      hale = smoothstep(0.05, 0.60, texture2D(uMainSampler[1], vUv, 3.0).b) * g * vAyar.w;
      s = isikla(r * mix(vRenk.rgb, vec3(1.0), min(1.0, h * 6.0)), n.xyz, met * 0.7);
      s = mix(s, r, min(1.0, h * 1.6)) * (1.0 - 0.25 * h) + r * h * g * 1.15 + vec3(1.0, 0.70, 0.34) * h * h * max(0.0, g - 0.85) * 0.75 + vec3(0.95, 0.34, 0.07) * hale * (1.0 - h) * 0.42;
    } else {
      float mx = max(r.r, max(r.g, r.b)), mn = min(r.r, min(r.g, r.b)), gec = pow(0.5 + 0.5 * sin(dot(yer, vEks.xy) * 1.05 - zaman * 9.5), 14.0) * isi;
      vec3 b = mix(vRenk.rgb, vec3(1.0), smoothstep(0.10, 0.26, (mx - mn) / max(mx, 0.02)));
      s = isikla(r * b, n.xyz, clamp(n.w, 0.0, 1.0)) * (1.0 + gec * 0.9) + (r * b + vec3(0.10, 0.08, 0.05)) * gec * (0.35 + 0.65 * smoothstep(0.55, 0.95, n.z));
    }
    if (vAyar.y > 0.002) {
      float q = gurultu(vYer.xy * 0.09) * 0.6 + gurultu(vYer.xy * 0.27) * 0.4, k = vAyar.y * 1.2;
      al *= smoothstep(k - 0.2, k, q); s += vec3(1.0, 0.5, 0.15) * (1.0 - smoothstep(k, k + 0.14, q)) * 0.8;
    }
    c = vec4(min(s, vec3(1.0)) * al, al) * a; c.rgb += vec3(1.0, 0.34, 0.07) * hale * (1.0 - al) * 0.40 * a;
  }` };

const cfg = (id) => store.config?.heroAbilities?.commander?.[id];
/** Math.hypot her çağrıda sayı kutular; bu kutulamaz */
const uzun = (a, b) => Math.sqrt(a * a + b * b);
const kis = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const yum = (a, b, x) => { const t = kis((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Diziliş için sabit rastgele sayı 0..1 */
const rast = (i, no) => { const v = Math.sin(i * 12.9898 + no * 78.233) * 43758.5453; return v - Math.floor(v); };
const cik = (t) => 1 - (1 - t) * (1 - t) * (1 - t);                                     // hızlı başlar, yumuşak oturur
const zipla = (t) => 1 + 2.4 * (t - 1) * (t - 1) * (t - 1) + 1.4 * (t - 1) * (t - 1);    // hedefi biraz aşıp oturur
const renkler = new Map();
/** Krallık rengi; koyu renk yerde kaybolmasın diye biraz açılır */
const takim = (id) => {
  const c = store.players?.[id]?.color || '#c9a24a'; let v = renkler.get(c);
  if (v === undefined) { const n = parseInt(c.slice(1), 16) || 0xffffff, k = (s) => Math.round((n >> s & 255) * 0.88 + 30); renkler.set(c, (v = k(16) << 16 | k(8) << 8 | k(0))); }
  return v;
};
/** Rengin dörtte üçü: künyenin zemininde ak sayı seçilsin */
const koyu = (c) => (c >> 1 & 0x7f7f7f) + (c >> 2 & 0x3f3f3f);
export const hostile = (o) => o === 'wild' || (o !== store.myPlayerId && store.players?.[o]?.teamId !== store.players?.[store.myPlayerId]?.teamId);
const dost = (o) => o !== 'wild' && !hostile(o);

// ---------------------------------------------------------------- sunucunun kuralları (server/heroes/abilities.js ile aynı)

const yapiR = (code) => (code === 99 ? 23 : code >= 11 ? 15.5 : 9.5), IN_R = 22;
const yapi = { x: 0, y: 0 };
/** Yapının ortası, dünya pikseli */
function yapiYer(s) { const o = s.code >= 11 && s.code !== 99 ? 0.5 : 0, gx = s.gx + o, gy = s.gy + o; yapi.x = (gx - gy) * KOK2 * LX * S; yapi.y = (gx + gy) * KOK2 * LY * S; return yapi; }

/** Yapının çatısı, tabanından yukarı dünya pikseli (sahnenin ölçüsü her çağrıda nesne üretir: bir kez okunur) */
const tepeler = new Map();
function tepe(scene, s) { const k = s.code * 10 + (s.level || 1); let v = tepeler.get(k); if (v === undefined) tepeler.set(k, (v = scene._yapiOlcu(s.code, s.level).tepe)); return v; }

/** Asılı damganın ucu yapının tabanından bu kadar yukarıda durur: seviye rozetinin (structures.js → badges) üstü */
const ustu = (scene, s) => tepe(scene, s) + ((s.code === 99 || s.code >= 11) && s.level >= 2 ? (s.code === 99 ? 24 : 16) + 12 * (scene._badgeK || 1) + 8 : 16);

const hit = { x: 0, y: 0, r: 0, h: 0, on: false, tip: DUSMAN, id: 0 };
/** Bu karenin birimleri: ciz() doldurur. Karede bir kez dolaşılır, yineleyici üretilmez */
const KIM = []; let kimN = 0;
const kimEkle = (u) => { KIM[kimN++] = u; };
/** Borunun hedefi (targetAt): noktaya en yakın düşman birim, yapı ya da in. Uzaklıklar burada hesaplanır: işleve sayı geçirmek bellek ayırır */
function snap(scene, x, y, pick) {
  const Y = store.structures, W = store.wolfDens; let en = pick * S, tip = -1, kim = null;
  for (let i = 0; i < kimN; i++) {
    const u = KIM[i]; if (!hostile(u.ownerId)) continue;
    const a = u.curX - x, b = u.curY - y, gap = Math.max(0, Math.sqrt(a * a + b * b) - (store.unitStats?.[u.kind]?.rad || 7) * S);
    if (gap < en || (gap === 0 && !kim)) { en = gap; tip = DUSMAN; kim = u; }
  }
  if (Y) for (let i = 0; i < Y.length; i++) {
    const s = Y[i]; if (!hostile(s.ownerId)) continue;
    yapiYer(s); const a = yapi.x - x, b = yapi.y - y, gap = Math.max(0, Math.sqrt(a * a + b * b) - yapiR(s.code) * S);
    if (gap < en || (gap === 0 && !kim)) { en = gap; tip = YAPI; kim = s; }
  }
  if (W) for (let i = 0; i < W.length; i++) {
    const d = W[i]; if (d.dead) continue;
    const a = d.wx * S - x, b = d.wy * S - y, gap = Math.max(0, Math.sqrt(a * a + b * b) - IN_R * S);
    if (gap < en || (gap === 0 && !kim)) { en = gap; tip = YAPI; kim = d; }
  }
  hit.on = !!kim; hit.x = x; hit.y = y; hit.r = 0; hit.id = 0; hit.tip = tip;
  if (tip === DUSMAN) { hit.x = kim.curX; hit.y = kim.curY; hit.r = 0.72 * MX; hit.h = kim.h || 100; hit.id = kim.id; }
  else if (kim && kim.code !== undefined) { yapiYer(kim); hit.x = yapi.x; hit.y = yapi.y; hit.r = yapiR(kim.code) * S * 1.1; hit.h = ustu(scene, kim); hit.id = kim.id; }
  else if (kim) { hit.x = kim.wx * S; hit.y = kim.wy * S; hit.r = IN_R * S * 1.1; hit.h = 162; hit.id = kim.zoneId ?? kim.id; }
  return hit;
}

/** Arazi: 0 açık, 1 dağ, 2 göl, 3 nehir, 4 deniz. (lx, ly) mantıksal */
let izgara = null, dag = null, gol = null, kapali = null, deniz = null;
function araziHazirla() {
  const tg = store.terrainGrid;
  if (tg === izgara) return;
  izgara = tg; dag = gol = kapali = deniz = null;
  if (!tg) return;
  const ac = (b) => { if (!b) return null; const s = atob(b), o = new Uint8Array(tg.cols * tg.rows); for (let i = 0; i < o.length; i++) o[i] = (s.charCodeAt(i >> 3) >> (7 - (i & 7))) & 1; return o; };
  dag = ac(tg.mountain); gol = ac(tg.lake); kapali = ac(tg.blocked);
  if (kapali) denizAyir(tg.cols, tg.rows);
}
/** Izgara denizle nehri ayırmaz; mızrak nehrin üstünden geçer, denizde durur. Nehir en çok 3 hücre endir: kıyısına 3 hücreden uzak su ve onun çevresi denizdir (maçta bir kez) */
function denizAyir(W, H) {
  const N = W * H, D = new Uint8Array(N), su = (i) => kapali[i] && !dag?.[i] && !gol?.[i];
  for (let i = 0; i < N; i++) D[i] = su(i) ? 99 : 0;
  for (let tur = 0; tur < 2; tur++) for (let q = 0; q < N; q++) {
    const i = tur ? N - 1 - q : q, x = i % W, y = (i / W) | 0, d = tur ? 1 : -1; if (!D[i]) continue;
    let en = D[i]; const X = x + d >= 0 && x + d < W, Y = y + d >= 0 && y + d < H;                     // haritanın dışı da denizdir: kıyı sayılmaz
    if (X) en = Math.min(en, D[i + d] + 1);
    if (Y) { en = Math.min(en, D[i + d * W] + 1); if (x > 0) en = Math.min(en, D[i + d * W - 1] + 1); if (x < W - 1) en = Math.min(en, D[i + d * W + 1] + 1); }
    D[i] = en;
  }
  deniz = new Uint8Array(N); for (let i = 0; i < N; i++) deniz[i] = D[i] > 3 ? 1 : 0;
  for (let k = 2; k < 5; k++) for (let i = 0; i < N; i++) {
    if (deniz[i] || !D[i]) continue;
    const x = i % W, y = (i / W) | 0;
    for (let b = -1; b < 2 && !deniz[i]; b++) for (let a = -1; a < 2; a++) if (x + a >= 0 && x + a < W && y + b >= 0 && y + b < H) { const v = deniz[i + b * W + a]; if (v && v < k) { deniz[i] = k; break; } }
  }
}
/** i numaralı hücrenin türü. Sıcak döngüler hücreyi kendileri bulup bunu çağırır: ondalık sayı işleve geçince bellek ayrılır, tam sayı geçince ayrılmaz */
const zemin = (i) => (kapali && !kapali[i] ? 0 : dag && dag[i] ? 1 : gol && gol[i] ? 2 : kapali ? (deniz[i] ? 4 : 3) : 0);
function arazi(lx, ly) {
  const tg = izgara;
  if (!tg) return 0;
  const cx = Math.max(0, Math.min(tg.cols - 1, Math.floor(lx / tg.cell))), cy = Math.max(0, Math.min(tg.rows - 1, Math.floor(ly / tg.cell)));
  return zemin(cy * tg.cols + cx);
}

const suda = (x, y) => { const t = arazi(x / S, y / S); return t === 4 || (t > 1 && !store.lakesFrozen); };

/** Toprağın çizilebileceği yer, 0..1: suda ve uçurumda 0, kıyıya yaklaşırken azalır */
function kuru(x, y) {
  let n = 0;
  for (let i = 0; i < 5; i++) { const X = x + (i === 1 ? 0.6 : i === 2 ? -0.6 : 0) * MX, Y = y + (i === 3 ? 0.6 : i === 4 ? -0.6 : 0) * MY; if (arazi(X / S, Y / S) !== 1 && !suda(X, Y)) n += 0.2; }
  return yum(0.5, 1, n);
}

/** Mızrağın saplanacağı uzaklık (m; laneEnd): ilk düşman yapısı, in ya da dağ. Göl ve nehrin üstünden geçer. (x, y) mantıksal, (mx, my) metre uzayında yön */
function laneStop(x, y, mx, my, range) {
  const X = x / LX, Y = y / LY, G = (X + Y) * KOK2, H = (Y - X) * KOK2, dg = (mx + my) * KOK2, dh = (my - mx) * KOK2;
  let best = range;
  const D = store.structures, W = store.wolfDens, tg = izgara;
  if (D) for (let i = 0; i < D.length; i++) {
    const s = D[i]; if (!hostile(s.ownerId)) continue;
    const lo = s.code === 99 ? 1.5 : 0.5, hi = s.code === 99 || s.code >= 11 ? 1.5 : 0.5;     // kale 3×3, kamp 2×2, ötekiler tek hücre
    const a = (s.gx - lo - G) / dg, b = (s.gx + hi - G) / dg, c = (s.gy - lo - H) / dh, d = (s.gy + hi - H) / dh;
    const from = Math.max(Math.min(a, b), Math.min(c, d)), to = Math.min(Math.max(a, b), Math.max(c, d));
    if (to >= Math.max(0, from) && from < best) best = Math.min(best, Math.max(0.25, Math.ceil(from * 4) / 4));      // sunucu çeyrek metre adımlar
  }
  if (W) for (let i = 0; i < W.length; i++) {
    const n = W[i]; if (n.dead) continue;
    for (let m = 0.25; m < best; m += 0.25) { const a = x + mx * m * LX - n.wx, b = y + my * m * LY - n.wy; if (a * a + b * b < IN_R * IN_R) best = m; }
  }
  if (tg) for (let m = 0.25; m < best || (m === best && m === range); m += 0.25) {
    const cx = Math.max(0, Math.min(tg.cols - 1, Math.floor((x + mx * m * LX) / tg.cell))), cy = Math.max(0, Math.min(tg.rows - 1, Math.floor((y + my * m * LY) / tg.cell))), t = zemin(cy * tg.cols + cx);
    if (t === 1 || t === 4) best = Math.max(0, m - 0.25);
  }
  return best;
}

/** Yarmanın yolu (tickDash): düz gider, kıyı ve dağ kenarında kayar, düşman duvarında durur. Dönen: kırılma ve bitiş noktası, mantıksal.
 *  Sunucu her adımdan SONRA durduğu noktanın çevresine bakar; o noktalar AD'dedir. Çıkış noktasına bakmaz: komutanın dibinde, geride kalan düşman vurulmaz */
const yol = { x1: 0, y1: 0, x2: 0, y2: 0 }, AD = new Float64Array(160), TIK = 0.1;      // TIK: sunucunun adımı, sn (net_config.js → tickMs)
let adim = 0;
const acik = (x, y) => { const t = arazi(x, y); return !t || ((t === 2 || t === 3) && store.lakesFrozen); };
/** Yarmayı durduran düşman duvar ve kapıları: menzildekiler, mantıksal yer */
const SUR = new Float64Array(128); let surN = 0;
function surlar(x, y, uz) {
  const D = store.structures; surN = 0;
  if (D) for (let i = 0; i < D.length && surN < SUR.length; i++) { const s = D[i]; if (s.code > 2 || !hostile(s.ownerId)) continue; yapiYer(s); const a = yapi.x / S - x, b = yapi.y / S - y; if (a * a + b * b < uz * uz) { SUR[surN++] = yapi.x / S; SUR[surN++] = yapi.y / S; } }
}
function dalis(x, y, mx, my, range, hiz) {
  const k = uzun(mx * LX, my * LY), ux = mx * LX / k, uy = my * LY / k, dur = 1e-3;
  let left = range * k, kir = false, tik = 0; const pay = hiz * k * TIK * (store.timeScale || 1);
  yol.x1 = x; yol.y1 = y; adim = 0; surlar(x, y, left + 24);
  while (left > dur) {
    if (tik < dur) tik = pay;
    const st = Math.min(8, left, tik); let nx = x + ux * st, ny = y + uy * st;
    let duvar = false; for (let i = 0; i < surN; i += 2) { const a = nx - SUR[i], b = ny - SUR[i + 1]; if (a * a + b * b < 129) duvar = true; }
    if (duvar) break;
    if (!acik(nx, ny)) {
      if (acik(nx, y)) ny = y; else if (acik(x, ny)) nx = x; else break;
      if (uzun(nx - x, ny - y) < st * 0.4) break;
      kir = true;
    }
    x = nx; y = ny; left -= st; tik -= st;
    if (adim < AD.length) { AD[adim++] = x; AD[adim++] = y; }
    if (!kir) { yol.x1 = x; yol.y1 = y; }
  }
  yol.x2 = x; yol.y2 = y;
  return yol;
}

/** Örnek yol aranırken menzildeki düşmanlar: komutana göre yer (m) */
const DU = new Float64Array(256);

/** Dörtgenin köşeleri: KabGfx._dort ile aynı sıra (a, b, c, d · u0 v0 u1 v1). Halka ve şerit karede yüzlerce dörtgen yazar: sayılar buradan geçer, çağrıda kutulanmaz */
const Q = new Float64Array(12), KOSE = [0, 2, 4, 0, 4, 6], KU = [8, 10, 10, 8, 10, 8], KV = [9, 9, 11, 9, 11, 11], KUC = [0, 1, 1, 0, 1, 0];
function dortgen(g) {
  if (g.n + 6 > g.cap) g.alloc(g.cap * 2);
  const V = g.V, T = g.T, C = g.C;
  for (let i = 0; i < 6; i++) { const o = g.n++ * 8, k = KOSE[i]; V[o] = Q[k]; V[o + 1] = Q[k + 1]; V[o + 2] = Q[KU[i]]; V[o + 3] = Q[KV[i]]; T[o + 4] = C[2]; T[o + 5] = C[3]; T[o + 6] = C[KUC[i]]; T[o + 7] = C[4]; }
}

// ----------------------------------------------------------------

/** Bir nişanın kendine ait hâli: başka yeteneğe geçilince eskisi bununla sönerek kapanır */
const HAL = ['id', 'ipucu', 'gor', 'ac', 'e', 'atis', 'mx', 'my', 'L', 'x', 'y', 'ux', 'uy', 'bx', 'by', 'hedef', 'asker', 'hr', 'on', 'oran', 'uctu'];
const kopya = (a, b) => { for (let i = 0; i < HAL.length; i++) b[HAL[i]] = a[HAL[i]]; };

export class Nisan {
  constructor(scene) {
    this.scene = scene;
    this.sayfa = kabSayfa(scene, 'nisan');
    this.alt = new KabGfx(scene, 80.9, this.sayfa, EK);     // yerdekiler, sınır nesneleri, flamalar: birim gölgesinin (82) altında; askeri, yüzünü, can çubuğunu örtemez
    this.ust = new KabGfx(scene, 8890, this.sayfa, EK);     // hedefteki sancak ve tuğ, asılı damga, künye: can çubuklarının (8550) üstünde, yüzen yazının (8950) altında
    if (this.alt.V) { this.alt.alloc(6144); this.ust.alloc(3072); }
    this.P = null;                                          // sayfa inince parçalar
    this.M = Array.from({ length: ISARET }, () => ({ live: false, on: false, ic: false, id: 0, tip: 0, d: '', x: 0, y: 0, r: 0, g: 0, h: 0, k: 0, t: 0, kg: 1 }));      // ic: görüşte
    this.B = Array.from({ length: OBEK }, () => ({ live: false, son: false, no: 0, n: 0, x: 0, y: 0, sx: 0, sy: 0, k: 0, ox: 0, oy: 0, hx: 0, hy: 0, yer: 0 }));      // borunun öbekleri
    this.O = { t: 0 }; kopya(this, this.O); this.T = { t: 0 }; kopya(this, this.T); this.O.id = null;      // sönen eski nişan, geçici yer
    this.id = null; this.ipucu = false; this.hero = null; this.imlec = false; this.gor = false; this.sus = null;       // gor: yol çiziliyor (imleç ya da örnek)
    this.ac = 0; this.e = 0; this.g = 0; this.kg = 0; this.bit = 0; this.atis = 0; this.t = 0; this.dt = 0; this.akis = 0;       // açılış; nişanın, işaretlerin ve künyenin görünürlüğü; kapanış süresi; atışa dönüşme 0..1
    this.tut = 0; this.tt = 0; this.uctu = 0; this.ac0 = 0; this.g0 = 0; this.atildi = false;       // mızrak: 1 elde, vuruş bekleniyor · 2 uçuyor (uctu: aldığı yol, m)
    this.mx = 1; this.my = 0; this.L = 0; this.x = 0; this.y = 0; this.ux = 0; this.uy = 0;    // yön (m), uzunluk (m), komutan, uç
    this.hedef = false; this.asker = false; this.hr = 0; this.on = 0; this.oran = 0; this.bx = 0; this.by = 0; this.say = 0; this.eski = -1; this.pop = 0; this.yon = NaN;
    this.kx = 0; this.ky = 0; this.KX = NaN; this.KY = 0; this.ax = 0; this.ay = 0; this.at = 0; this.aox = 0; this.aoy = 0;       // künyenin istenen ve şimdiki yeri; tuğun kayması
    this.ara = 0; this.arY = 0; this.arN = 0; this.arU = 0; this.sal = 0;       // örnek yol: sonraki aramaya kalan (sn), bulunan yön, vuracağı, vurduğu en uzak düşman (m), salınım (radyan)
    this.K = SUREN.map((id) => ({ id, e: ETKI[id], el: null, on: false, x: 0, y0: 0, y1: 0 })); this.en = 0; this.sol = 0;      // süren etkinin kayışları: sağ ucu, üstü, altı (ekran pikseli); künyenin sol payı
    this.kal = 1; this.kes = false; this.yer = 0; this.ucR = 0; this.ucB = 0; this.bos = { sol: 84, sag: 84, ust: 138, alt: 118 };      // askerlerin damgasının boyu (kalabalıkta küçülür); şerit suda kesilir; künyenin yeri; örnek yolun ucu (m); arayüzün kenarlarda kapladığı ekran pikseli
    this.buy = 1; this.z = 1; this.gece = 0; this.v = null; this.renk = 0xffffff;
  }

  /** Kare başı: katmanlar boşaltılır */
  sil() { this.alt.clear(); this.ust.clear(); }

  /** Maç değişti ya da göz moduna geçildi: süren her şey atılır */
  temizle() { this.id = this.O.id = this.sus = null; this.hero = null; this.ac = this.e = this.g = this.kg = this.bit = this.atis = this.tut = 0; this.yon = this.KX = NaN; for (const m of this.M) m.live = false; for (const b of this.B) b.live = false; for (const k of this.K) k.on = false; KIM.length = kimN = 0; this.sil(); }

  birak() {}                                                // katmanları sahne, dokuyu sayfa kendisi bırakır

  _komutan() {
    const U = this.scene.unitSprites, h = this.hero;
    if (h && U.get(h.id) === h && h.ownerId === store.myPlayerId) return h;
    for (const u of U.values()) if (u.heroic && u.ownerId === store.myPlayerId) return (this.hero = u);
    return (this.hero = null);
  }

  /** İstenen yetenek. İpucu sürerken yetenek kullanıldıysa sahne efektindir: imleç düğmeden ayrılana dek ipucu susar */
  _ister() {
    if (store.mode !== 'playing') return null;
    const aim = store.abilityAim, ip = store.abilityHint;
    if (ip !== this.sus) this.sus = null;
    if (aim || !ip) return aim || null;
    const c = this._komutan()?.cast; if (c && !c.aim && c.ab === ip) this.sus = ip;
    return this.sus ? null : ip;
  }

  ciz(dt) {
    const ister = this._ister(), O = this.O;
    if (store.terrainGrid !== izgara) araziHazirla();       // maçın ilk karesinde bir kez: ilk nişana iş kalmaz
    if (!ister && !this.id) return;
    if (!this.P) { if (!this.sayfa.hazir) return; this.P = {}; for (const a of PARCA) this.P[a] = this.sayfa.k[a]; }
    const scene = this.scene, h = this._komutan(), ab = h && ister && cfg(ister), cam = scene.cameras.main, p = scene.input.activePointer;
    this.dt = dt;
    if (ab) {
      const ip = !store.abilityAim;
      if (this.id !== ister) {
        if (this.id) { kopya(this, O); O.t = 0; }            // eskisi yerinde söner; mühürler ve künye yeni nişana kalır
        this.id = ister; this.ac = 0; this.eski = -1; this.yon = NaN; this.ara = 0;
      } else if (this.bit || this.tut) this.ac = 1 - Math.sqrt(1 - kis(this.e));
      this.ipucu = ip; this.bit = this.tut = this.atis = this.uctu = 0;
      this.ac = Math.min(1, this.ac + dt / AC); this.e = 1 - (1 - this.ac) * (1 - this.ac);     // ilk karede bile görünür
      this.g = Math.min(1, this.g + dt / 0.09); this.kg = Math.min(1, this.kg + dt / 0.12);
    }
    kimN = 0; scene.unitSprites.forEach(kimEkle);
    if (!ab) this._kapanis(dt, h, p, scene);
    if (!this.id) return;
    this.t += dt; this.v = cam.worldView; this.z = cam.zoom; this.buy = Math.min(3, Math.max(1, (IS_MOBILE ? 0.50 : 0.40) / cam.zoom)); this.gece = scene.dayNight?.night || 0; this.renk = takim(store.myPlayerId);
    this.akis += dt * (1 + this.atis * (this.tut ? 2.2 : 6)) * (calm?.matches ? 0.45 : 1);
    kabIsik(scene, this.alt, false); kabIsik(scene, this.ust, true); if (this.gece > 0.02) { mesale(this.alt, 1.15 * this.gece, 0); mesale(this.ust, 0.55 * this.gece, 0.62 * this.gece); }
    if (IS_MOBILE) { const b = this.bos, yatik = this.v.width > this.v.height; b.sol = yatik ? 128 : 84; b.sag = yatik ? 118 : 84; b.ust = yatik ? 138 : 205; b.alt = yatik ? 118 : 150; }
    this._kayislar(); const a = cfg(this.id);
    if (!this.bit && !this.tut) {
      if (h) { this.x = h.curX; this.y = h.curY; }
      this.imlec = !this.ipucu && (!p.wasTouch && !IS_MOBILE || (p.isDown && !scene.dragMoved));      // dokunmatikte imleç yalnız parmak basılıyken vardır
      this.gor = this.imlec;
      for (const m of this.M) m.on = false;
      this.say = 0;
      this._olc(h, a, cam, p.x, p.y);
      if (this.say !== this.eski) { this.pop = this.eski < 0 ? 0 : 1; this.eski = this.say; }
    } else this._izle();
    this.pop = Math.max(0, this.pop - dt / 0.18);
    const M = this.M, v = this.v, x0 = v.x - 300, x1 = v.right + 300, y0 = v.y - 300, y1 = v.bottom + 300;
    for (let i = 0; i < M.length; i++) { const m = M[i]; if (!m.live) continue; const k = m.k + (m.on ? dt / 0.13 : -dt / 0.10); m.k = k < 0 ? 0 : k > 1 ? 1 : k; m.t += dt; m.ic = m.x > x0 && m.x < x1 && m.y > y0 && m.y < y1; if (k <= 0) m.live = false; }
    this._obekle(dt);
    if (O.id && cfg(O.id)) {
      const q = (O.t += dt) / GECIS;
      if (q < 1) { const T = this.T, e = O.e; kopya(this, T); kopya(O, this); this.e = e * (1 - q * q); this['_' + O.id]?.(cfg(O.id), null); kopya(T, this); } else O.id = null;
    }
    const boru = this.id === 'rally'; if (boru) this._dostlar();      // borunun okları ve flamaları askerin damgasının üstünden geçer
    this['_' + this.id]?.(a, h);
    if (!boru) this._dostlar();
    this._isaretler();
    this._kunye();
  }

  /** Nişan kapanıyor: vazgeçme söner; atış korlanıp dağılır. Mızrak vuruş olayına kadar elde kalır, uçarken geçtiği yolu yakar */
  _kapanis(dt, h, p, scene) {
    this.O.id = null;
    if (!this.bit && !this.tut) {                           // haritaya bırakılan sol tuş ya da parmak: atıldı. Değilse vazgeçildi
      this.atildi = this.ipucu ? !!this.sus : !!h && p.upElement === scene.game.canvas && performance.now() - p.upTime < 120 && p.button !== 2;
      if (this.atildi && !this.ipucu) this._sonOlc(h, scene.cameras.main, p);
      this.ac0 = this.e; this.g0 = this.g; this.tt = 0; this.tut = this.atildi && !this.ipucu && this.gor && this.id === 'spear' ? 1 : 0;
    }
    this.kg = Math.max(0, this.kg - dt / 0.09);
    if (this.tut) {
      const c = h?.cast, bizim = c && c.ab === 'spear' && !c.aim; this.tt += dt;
      if (this.tut === 1) {
        this.atis = Math.min(0.8, this.tt / 0.34); this.ac = Math.min(1, this.ac + dt / AC); this.e = Math.min(1, this.e + dt / AC); this.ac0 = this.e;
        if (bizim && c.struck) { this.tut = 2; this.tt = 0; } else if (!h || this.tt > (bizim ? 1.4 : 0.6)) { this.tut = 0; this.atildi = false; }        // sunucu kabul etmedi ya da mızrak kesildi
      } else { this.uctu = this.tt / UCUS * this.L; if (this.tt >= UCUS) { this.tut = 0; this.uctu = this.L; } }
      if (this.tut) return;
    }
    this.bit += dt; const q = kis(this.bit / (this.atildi ? ATIS : KAPAN));
    this.atis = this.atildi ? Math.max(this.atis, q) : 0; this.e = this.ac0 * (1 - q * q); this.g = this.g0 * (1 - q * q);
    if (q >= 1 || !cfg(this.id)) { this.id = null; this.e = this.g = this.kg = 0; this.KX = NaN; for (const m of this.M) m.live = false; for (const b of this.B) b.live = false; }
  }

  /** Atış parmağın ya da tuşun kalktığı yere gider: basıp bırakma, imlecin sıçraması tek kareye sığdıysa nişan orayı hiç görmemiştir */
  _sonOlc(h, cam, p) {
    this.x = h.curX; this.y = h.curY; this.imlec = this.gor = true; this.say = 0;
    for (const m of this.M) m.on = false;
    this._olc(h, cfg(this.id), cam, p.upX, p.upY); this.eski = this.say;
  }

  /** Kapanırken yeni ölçüm yapılmaz; işaretler taşıyanı izler */
  _izle() { const U = this.scene.unitSprites; for (const m of this.M) if (m.live && m.tip !== YAPI) { const u = U.get(m.id); if (u) { m.x = u.curX; m.y = u.curY; } else m.on = false; } }

  /** Sunucunun vuracağı ya da etkileyeceği herkesi bulur, işaretler; ucu ve yönü yazar. (ex, ey) imlecin ekrandaki yeri */
  _olc(h, a, cam, ex, ey) {
    const X = this.x, Y = this.y, id = this.id, im = this.imlec, w = im ? cam.getWorldPoint(ex, ey, NOKTA) : NOKTA, wx = w.x, wy = w.y;
    if (im) { const vx = (wx - X) / MX, vy = (wy - Y) / MY, l = Math.sqrt(vx * vx + vy * vy); if (l > 0.05) { this.mx = vx / l; this.my = vy / l; } }
    if (id === 'spear') {
      const uz = im ? a.rangeM : this._ornek(h, a, a.blastM, 0), mx = this.mx, my = this.my, L = laneStop(X / S, Y / S, mx, my, a.rangeM), cx = mx * L, cy = my * L, R2 = a.rangeM * a.rangeM, B2 = a.blastM * a.blastM;
      for (let i = 0; i < kimN; i++) {
        const u = KIM[i]; if (!hostile(u.ownerId)) continue;
        const dx = (u.curX - X) / MX, dy = (u.curY - Y) / MY, t = dx * mx + dy * my, n = dx * my - dy * mx, px = dx - cx, py = dy - cy;
        if ((t >= 0 && t <= L && n <= a.widthM && n >= -a.widthM) || px * px + py * py <= B2) this._birim(u, DUSMAN, 1);
        else if (!im && dx * dx + dy * dy <= R2) this._birim(u, DUSMAN, OLASI);         // olası hedef: işaretlenir, sayılmaz
      }
      this._yapilar(X + cx * MX, Y + cy * MY, a.blastM);
      const l = this.L = Math.min(L, uz); this.ux = X + mx * l * MX; this.uy = Y + my * l * MY;       // dar ekranda örnek yol kısa çizilir; sayım gerçek atışındır
    } else if (id === 'breach') {
      const uz = im ? a.rangeM : this._ornek(h, a, 1.45, 3), R2 = a.rangeM * a.rangeM, r2 = a.width * a.width; dalis(X / S, Y / S, this.mx, this.my, a.rangeM, a.speedM);
      for (let i = 0; i < kimN; i++) {
        const u = KIM[i]; if (!hostile(u.ownerId)) continue;
        const x = u.curX / S, y = u.curY / S, dx = (u.curX - X) / MX, dy = (u.curY - Y) / MY; let vur = false;
        for (let k = 0; k < adim && !vur; k += 2) { const p = x - AD[k], q = y - AD[k + 1]; vur = p * p + q * q <= r2; }
        if (vur) this._birim(u, DUSMAN, 1);
        else if (!im && dx * dx + dy * dy <= R2) this._birim(u, DUSMAN, OLASI);
      }
      if (uz < a.rangeM) dalis(X / S, Y / S, this.mx, this.my, uz, a.speedM);
      this.ux = yol.x2 * S; this.uy = yol.y2 * S; this.bx = yol.x1 * S; this.by = yol.y1 * S; this.L = uzun((this.bx - X) / MX, (this.by - Y) / MY);
    } else if (id === 'rally') {
      const r = a.radius * S, M = this.M;
      for (let i = 0; i < kimN; i++) { const u = KIM[i]; if (u.ownerId !== store.myPlayerId || u.heroic) continue; const dx = u.curX - X, dy = u.curY - Y; if (dx * dx + dy * dy <= r * r) this._birim(u, DOST, 1); }
      const T = hit;
      if (im) { const d = uzun(wx - X, wy - Y) || 1, far = Math.min(d, a.range * S); snap(this.scene, X + (wx - X) / d * far, Y + (wy - Y) / d * far, a.pick); }
      else {                                                // örnek hedef: en yakın düşman
        let en = a.range * S * a.range * S; hit.on = false;
        for (let i = 0; i < kimN; i++) { const u = KIM[i]; if (!hostile(u.ownerId)) continue; const dx = u.curX - X, dy = u.curY - Y, d = dx * dx + dy * dy; if (d < en) { en = d; hit.x = u.curX; hit.y = u.curY; hit.r = 0.72 * MX; hit.h = u.h || 100; hit.on = true; hit.tip = DUSMAN; hit.id = u.id; } }
        this.gor = hit.on; if (!hit.on) { this.hedef = false; return; }
      }
      this.ux = T.x; this.uy = T.y; this.hedef = T.on; this.asker = T.on && T.tip === DUSMAN; this.hr = T.r; this.oran = uzun(T.x - X, T.y - Y) / (a.range * S);
      if (T.on) { const m = this._isaret(T.id, T.tip, 2, ''); if (m) { m.x = T.x; m.y = T.y; m.r = T.r / MX; m.h = T.h; } }
      const lx = (T.x - X) / MX, ly = (T.y - Y) / MY, m = uzun(lx, ly); if (m > 0.05) { this.mx = lx / m; this.my = ly / m; this.L = m; }
      const mx = this.mx, my = this.my; let on = 1.2;
      for (let i = 0; i < M.length; i++) { const m = M[i]; if (!m.live || !m.on || m.tip !== DOST) continue; const px = (m.x - X) / MX, py = (m.y - Y) / MY, t = px * mx + py * my + 1.4, n = px * my - py * mx; if (n < 2.4 && n > -2.4 && t > on) on = t; }
      this.on = on;
    } else if (id === 'warcry' || id === 'shieldwall' || id === 'banner') {
      const rx = id === 'banner' ? a.radiusM * MX : a.radius * S, ry = id === 'banner' ? a.radiusM * MY : rx;
      for (let i = 0; i < kimN; i++) { const u = KIM[i]; if (!dost(u.ownerId)) continue; const dx = (u.curX - X) / rx, dy = (u.curY - Y) / ry; if (dx * dx + dy * dy <= 1) this._birim(u, DOST, 1); }
    } else {                                                // yer sarsan darbe ve kıyamet: halkanın içi
      const R = a.radiiM ? a.radiiM[a.radiiM.length - 1] : a.radius / LX, r0 = a.radiiM ? a.radiiM[0] : a.radiusIn / LX, r1 = a.radiiM ? a.radiiM[1] : r0;
      for (let i = 0; i < kimN; i++) {
        const u = KIM[i]; if (!hostile(u.ownerId)) continue;
        const dx = (u.curX - X) / MX, dy = (u.curY - Y) / MY, d = dx * dx + dy * dy;
        if (d <= R * R) this._birim(u, DUSMAN, d <= r0 * r0 ? 1.35 : d <= r1 * r1 ? 1.05 : 0.8);
      }
      this._yapilar(X, Y, R);
    }
  }

  /** Komutandan bu yönde (radyan, yer ölçüsü) ucu r metre yarıçaplı, ucunda boy metrelik nesne dikilen bir yol, düğmelerin altına girmeden kaç metre uzar */
  _sigar(w, r, boy) {
    const v = this.v, z = this.z, b = this.bos, c = Math.cos(w), s = Math.sin(w), X = (c > 0 ? v.right - b.sag / z - this.x : this.x - v.x - b.sol / z) / MX - r, Y = (s > 0 ? v.bottom - (b.alt - 30) / z - this.y : this.y - v.y - (b.ust + 26) / z) / MY - r - boy;
    return Math.min(X / Math.max(0.01, Math.abs(c)), Y / Math.max(0.01, Math.abs(s)));
  }

  /** İmleç yok: örnek yol en çok düşman vuran yöne döner. Vurulacak kimse yoksa en yakın düşmana (o da yoksa komutanın baktığı yere) bakar ve ağır ağır salınır.
   *  Telefonda yol ekranın boş alanına sığar: yer darsa kısalır ama saydığı düşmanların hepsinden geçer. r: ucun yarıçapı, boy: uçta dikilen nesnenin boyu (m). Dönen: çizilecek yolun boyu (m) */
  _ornek(h, a, r, boy) {
    const R = a.rangeM; this.ucR = r; this.ucB = boy;
    if ((this.ara -= this.dt) <= 0) { this.ara = ARA; if (!(this.arN = this._enCok(a, r, boy))) this._bosYon(h, R, r, boy); }
    const w = this.arY; if (this.yon !== this.yon) { this.yon = w; this.sal = this.arN ? 0 : 0.30; }
    let f = w - this.yon; if (f > Math.PI) f -= TAU; else if (f < -Math.PI) f += TAU;
    this.yon += f * Math.min(1, this.dt * 7); if (this.yon > Math.PI) this.yon -= TAU; else if (this.yon < -Math.PI) this.yon += TAU;
    this.sal += ((this.arN ? 0 : 0.30) - this.sal) * Math.min(1, this.dt * 5);
    const son = this.yon + (calm?.matches ? 0 : this.sal * Math.sin(this.t * 1.6)); this.mx = Math.cos(son); this.my = Math.sin(son); this.gor = true;
    return IS_MOBILE ? Math.min(R, Math.max(3, this.arN ? this.arU + r * 0.8 : 0, this._sigar(son, r, boy))) : R;
  }

  /** Vurulacak kimse yok: en yakın düşmanın yönü; telefonda açık yana kayar */
  _bosYon(h, R, r, boy) {
    let en = R * R, vx = (h?.fx || 0) / LX, vy = (h?.fy || 0) / LY; if (!vx && !vy) vx = 1;
    for (let i = 0; i < kimN; i++) { const u = KIM[i]; if (!hostile(u.ownerId)) continue; const dx = (u.curX - this.x) / MX, dy = (u.curY - this.y) / MY, d = dx * dx + dy * dy; if (d < en && d > 0.04) { en = d; vx = dx; vy = dy; } }
    let w = Math.atan2(vy, vx);
    if (IS_MOBILE) { let iyi = -1e9, w1 = w; for (let i = 0; i < 17; i++) { const q = ((i + 1) >> 1) * 0.2 * (i & 1 ? 1 : -1), l = Math.min(R, 8, this._sigar(w + q, r, boy), this._sigar(w + q + 0.3, r, boy), this._sigar(w + q - 0.3, r, boy)) - Math.abs(q) * 1.7 + (Math.cos(w + q - this.yon) > 0.96 ? 0.5 : 0); if (l > iyi) { iyi = l; w1 = w + q; } } w = Math.atan2(Math.sin(w1), Math.cos(w1)); }
    this.arY = w;
  }

  /** En çok düşman vuran yön (arY), sunucunun kuralıyla. Eşitse yolun ortasına en yakın dizilen, telefonda ekrana en iyi sığan; az farkla yön değiştirmez. Dönen: kaç düşman */
  _enCok(a, r, boy) {
    const X = this.x, Y = this.y, R = a.rangeM, mizrak = this.id === 'spear', yan = mizrak ? a.blastM : 2.4, uz = R + yan; let n = 0, iyi = -1e9, say = 0;
    for (let i = 0; i < kimN && n < DU.length; i++) { const u = KIM[i]; if (!hostile(u.ownerId)) continue; const dx = (u.curX - X) / MX, dy = (u.curY - Y) / MY; if (dx * dx + dy * dy <= uz * uz) { DU[n++] = dx; DU[n++] = dy; } }
    if (!n) return 0;
    for (let q = 0; q < YONLER; q++) {
      const w = q / YONLER * TAU - Math.PI, mx = Math.cos(w), my = Math.sin(w); let ust = 0, v = 0, kay = 0, u = 0;
      for (let i = 0; i < n; i += 2) { const l = DU[i] * my - DU[i + 1] * mx; if (l <= yan && l >= -yan && DU[i] * mx + DU[i + 1] * my >= -yan) ust++; }
      if (!ust || ust * 10 + 6 < iyi) continue;            // bu yönde daha çoğu olamaz: yol hesaplanmaz
      if (mizrak) {
        const L = laneStop(X / S, Y / S, mx, my, R), B2 = a.blastM * a.blastM;
        for (let i = 0; i < n; i += 2) { const dx = DU[i], dy = DU[i + 1], t = dx * mx + dy * my, l = dx * my - dy * mx, px = dx - mx * L, py = dy - my * L; if ((t >= 0 && t <= L && l <= a.widthM && l >= -a.widthM) || px * px + py * py <= B2) { v++; kay += l < 0 ? -l : l; if (t > u) u = t; } }
      } else {
        dalis(X / S, Y / S, mx, my, R, a.speedM); const r2 = a.width * a.width;
        for (let i = 0; i < n; i += 2) { const x = X / S + DU[i] * LX, y = Y / S + DU[i + 1] * LY; for (let k = 0; k < adim; k += 2) { const p = x - AD[k], c = y - AD[k + 1]; if (p * p + c * c <= r2) { const l = DU[i] * my - DU[i + 1] * mx; v++; kay += l < 0 ? -l : l; const t = DU[i] * mx + DU[i + 1] * my; if (t > u) u = t; break; } } }
      }
      if (!v) continue;
      const puan = v * 10 - kay / v * 1.5 + (IS_MOBILE ? Math.min(8, this._sigar(w, r, boy)) * 0.25 : 0) + (Math.cos(w - this.yon) > 0.97 ? 3 : 0);
      if (puan > iyi) { iyi = puan; say = v; this.arY = w; this.arU = u; }
    }
    return say;
  }

  /** Etki alanına giren düşman yapıları ve inler. Döngüde bellek ayrılmaz: uzaklık burada, çatı yalnız alandaki yapıda hesaplanır */
  _yapilar(x, y, R) {
    const D = store.structures, W = store.wolfDens;
    if (D) for (let i = 0; i < D.length; i++) {
      const s = D[i]; if (!hostile(s.ownerId)) continue;
      yapiYer(s); const r = yapiR(s.code), a = (yapi.x - x) / MX, b = (yapi.y - y) / MY, u = R + r / LX; if (a * a + b * b > u * u) continue;
      const m = this._isaret(s.id, YAPI, 1, ''); this.say++; if (m) { m.x = yapi.x; m.y = yapi.y; m.r = r * S * 1.1 / MX; m.h = ustu(this.scene, s); }
    }
    if (W) for (let i = 0; i < W.length; i++) {
      const d = W[i]; if (d.dead) continue;
      const a = (d.wx * S - x) / MX, b = (d.wy * S - y) / MY, u = R + IN_R / LX; if (a * a + b * b > u * u) continue;
      const m = this._isaret(d.zoneId ?? d.id, YAPI, 1, ''); this.say++; if (m) { m.x = d.wx * S; m.y = d.wy * S; m.r = IN_R * S * 1.1 / MX; m.h = 162; }
    }
  }

  _birim(u, tip, g) {
    if (g !== OLASI) this.say++;
    const m = this._isaret(u.id, tip, g, tip === DOST ? DAMGA[this.id] : '');
    if (m) { m.x = u.curX; m.y = u.curY; m.r = (0.62 + (store.unitStats?.[u.kind]?.rad || 7) * 0.012) * (u.heroic ? 1.35 : 1); m.h = u.h || 100; }
  }

  /** Bu hedefin işareti: varsa o, yoksa boş yuva (yer kalmadıysa null). Yerini ve boyunu çağıran yazar */
  _isaret(id, tip, g, d) {
    const M = this.M; let b = null;
    for (let i = 0; i < M.length; i++) { const m = M[i]; if (!m.live) b = b || m; else if (m.id === id && m.tip === tip && m.d === d) { b = m; break; } }
    if (!b) return null;
    if (!b.live) { b.live = true; b.id = id; b.tip = tip; b.d = d; b.k = 0; b.t = 0; b.g = g; b.kg = 1; }
    b.on = true; b.g += (g - b.g) * 0.25; return b;
  }

  // ================================================================ yetenekler

  _spear(a, h) {
    const { alt, P } = this, e = this.e, isi = (1 + 0.75 * this.gece) * (1 + this.atis * 0.8), coz = this.tut ? 0 : this.atis * 0.9, gec = this.uctu;
    this._menzil(a.rangeM * MX, a.rangeM * MY, this.imlec ? 1.15 : 9, 1);
    if (this.gor) {
      const L = this.L * cik(kis(this.ac * 1.15)), R = a.blastM, son = Math.max(0.4, L - R * 0.55), en = Math.max(1, this.buy * 0.62), nx = -this.my * MX * en, ny = this.mx * MY * en, bas = Math.max(0.9, gec);
      this.kes = true; this._serit(alt, 'oluk', this.x, this.y, this.mx, this.my, bas, son, nx, ny, 0xffffff, e, gec ? 2.2 : 1.1, 0.9, 0, KOR, isi, coz, 1); this.kes = false;      // su yarılmaz: gölün üstünde yalnız mızraklar akar
      const b = kis((this.ac - 0.45) / 0.55) * (this.bit ? kis(e * 3) : 1);
      if (b > 0) this._patlak(this.ux, this.uy, R * (0.72 + 0.28 * zipla(b)), b, isi * 1.05, coz * 0.7);
      this._akin(P.uc, 1.24 * Math.max(1, this.buy * 0.92), 2.2, 8, this.x, this.y, this.mx, this.my, Math.max(1.7, gec + 0.8), L - 0.9, 0.96, KAB.ESYA, 0xffffff, e * (1 - kis(this.atis * 1.4 - 0.4)), 0.9 + 0.5 * this.gece);
    }
    if (h && !gec) this._elde(h, Math.max(e, this.atis));
    if (this.imlec) this._kunyeYer(this.ux, this.uy, a.blastM, 0, 1.0); else this._kunyeUst(a.rangeM * MX, a.rangeM * MY);
    this.simge = 's_kilic'; this.dostum = false;
  }

  _breach(a, h) {
    const { alt, ust, P } = this, e = this.e, by = Math.max(1, this.buy * 0.8);
    this._menzil(a.rangeM * MX, a.rangeM * MY, this.imlec ? 1.15 : 9, 1);
    if (this.gor) {
      const px = this.bx - this.x, py = this.by - this.y, l = uzun(px, py) || 1, w = a.width * S / SERIT.toprak[2], L = this.L * cik(kis(this.ac * 1.15)), kirik = uzun(this.ux - this.bx, this.uy - this.by) > 0.8 * MX, coz = this.atis * 0.7;
      this._serit(alt, 'toprak', this.x, this.y, this.mx, this.my, 0.5, L, -py / l * w, px / l * w, 0xffffff, e, 1.8, kirik ? 0.3 : 1.4, 0, KAB.ESYA, 0, coz, 0);
      const s = 0.98 * Math.max(1, this.buy * 0.95);
      if (kirik && this.ac > 0.7) { const qx = (this.ux - this.bx) / MX, qy = (this.uy - this.by) / MY, m = uzun(qx, qy), ql = uzun(this.ux - this.bx, this.uy - this.by); this._serit(alt, 'toprak', this.bx, this.by, qx / m, qy / m, -0.3, m, -(this.uy - this.by) / ql * w, (this.ux - this.bx) / ql * w, 0xffffff, e, 0.3, 1.4, 0, KAB.ESYA, 0, coz, 0); this._akin(P.ok, s, 2.35, 9, this.bx, this.by, qx / m, qy / m, 0.2, m - 1.4, 1, OK, this.renk, e, PARILTI); }
      this._akin(P.ok, s, 2.35, 9, this.x, this.y, this.mx, this.my, 1.5, L - (kirik ? 0.2 : 1.7), 1.08, OK, this.renk, e, PARILTI);
      const b = kis((this.ac - 0.4) / 0.6) * (this.bit ? kis(e * 3) : 1);
      if (b > 0) {                                          // madalyon yere vurulur: önce yüksekte ve büyük, sonra oturur; ardında tuğ dikilir
        const boy = (1 + (1 - cik(b)) * 0.7) * by, yuk = (1 - cik(b)) * 1.5 + 0.10 + this.atis * 0.5, x = this.ux, y = this.uy;
        alt.renk(0x0a0603, 0.62 * b).tur(KAB.LEKE, 0, 0, 0.35).elips(x + 0.05 * MX, y + 0.04 * MY, 1.75 * boy);
        alt.renk(0, 0.55 * b).tur(KAB.GOLGE, 0.3).yerde(P.damga, x + yuk * 0.8 * MX, y - yuk * 0.05 * MY, boy);
        alt.renk(this.renk, b).tur(KAB.TAKIM, 0, this.atis * 0.9).yerde(P.damga, x, y - yuk * MY, boy);
        if (h) this._tugYeri(x, y, by);
        const X = x + this.ax * MX, Y = y + this.ay * MY, kare = (this.t * 8) % 6, ayna = this.mx < -0.15;
        alt.renk(0x080402, 0.5 * b).tur(KAB.LEKE, 0, 0, 0.2).elips(X, Y, 0.42 * by);
        alt.renk(0x000000, 0.5 * b).tur(KAB.GOLGE).golge(P.alem, X, Y, by, kare, ayna);
        ust.renk(this.renk, kis(b * 2.2)).tur(KAB.TAKIM, 0, this.atis * 0.7).dik(P.alem, X, Y - (1 - cik(b)) * 1.8 * MY, by, kare, ayna);
      }
    }
    if (this.imlec) this._kunyeYer(this.ux, this.uy, 1.45 * by, 3.1 * by * MY, 1.7); else this._kunyeUst(a.rangeM * MX, a.rangeM * MY);
    this.simge = 's_kilic'; this.dostum = false;
  }

  /** Tuğ madalyonun ortasına ya da kenarına dikilir: can çubuğunu ve yüzü en az örten yere. Yer arada bir yeniden seçilir, oraya yumuşak kayar */
  _tugYeri(x, y, b) {
    this.at -= this.dt;
    if (this.at <= 0 || this.ac < 0.5) {
      this.at = 0.4; let en = 1e9;
      for (let i = 0; i < TUG.length; i += 2) {
        const X = x + TUG[i] * b * MX, Y = y + TUG[i + 1] * b * MY, c = this._ortme(X - 0.5 * b * MX, Y - 3.6 * b * MY, X + 0.55 * b * MX, Y - 1.0 * b * MY) + i * 0.12;
        if (c < en) { en = c; this.aox = TUG[i] * b; this.aoy = TUG[i + 1] * b; }
      }
      if (this.ac < 0.5) { this.ax = this.aox; this.ay = this.aoy; }
    }
    const k = Math.min(1, this.dt * 12); this.ax += (this.aox - this.ax) * k; this.ay += (this.aoy - this.ay) * k;
  }

  /** Dikdörtgenin altında kalan can çubuğu (2) ve gövde (1) sayısı; dünya pikseli */
  _ortme(x0, y0, x1, y1) {
    let n = 0; const w = 14 / this.z;
    for (let i = 0; i < kimN; i++) {
      const u = KIM[i], x = u.curX, y = u.curY; if (x + w < x0 || x - w > x1) continue;
      const b = y - (u.h || 100) - 12; if (b > y0 - 8 && b < y1 + 8) n += 2;
      if (y > y0 && b < y1 && x > x0 - 12 && x < x1 + 12) n += (Math.min(y, y1) - Math.max(b, y0)) / (y - b);
    }
    return n;
  }

  _rally(a) {
    const { alt, ust, P } = this, e = this.e, r = a.radius * S;
    this._kaziklar(r);
    if (this.gor) {
      if (this.imlec) this._menzil(a.range * S, a.range * S, 0.75, yum(0.50, 0.80, this.oran));
      const by = Math.max(1, this.buy * 0.92), T = this.hedef ? this.hr / MX * 0.9 : 0.4;
      // Her öbeğin önünde hedefe dönük kısa bir akın; ordunun önünden hedefe tek, iri yol. Akın yola girmeden biter
      const bas = Math.min(this.on, this.L * 0.55), ox = this.x + this.mx * bas * MX, oy = this.y + this.my * bas * MY, L = (this.L - bas) * cik(kis(this.ac * 1.15)), w = 0.62 * by;
      if (this.L > 2.2) {
        this.kes = true; this._serit(alt, 'toprak', ox, oy, this.mx, this.my, 0, L - T, -this.my * MX * w, this.mx * MY * w, 0xffffff, 0.94 * e, 1.6, 0.8, 0, KAB.ESYA, 0, this.atis * 0.7, 0); this.kes = false;      // suda ve uçurumda yalnız oklar
        for (const b of this.B) if (b.live) this._kol(b, e * b.k, by, bas);
        this._akin(P.ok, 0.84 * by, 2.1, 7, ox, oy, this.mx, this.my, 0.3, L - T - 0.7, 1.1, OK, this.renk, e, PARILTI);
      }
      if (!this.hedef) {                                    // boş yere: sancak saplanır
        const b = kis((this.ac - 0.25) / 0.75), boy = 1.12 * Math.max(1, this.buy * 0.85), dus = (1 - cik(b)) * 1.6 * MY, kare = (this.t * 9) % P.sancak.n;
        alt.renk(0x080402, 0.6 * e * b).tur(KAB.LEKE, 0, 0, 0.15).elips(this.ux, this.uy, 0.75 * boy);
        alt.renk(0xffffff, e * b).tur(KAB.ESYA).yerde(P.tumsek, this.ux, this.uy, 0.95 * boy);
        alt.renk(0x000000, 0.52 * e * b).tur(KAB.GOLGE).golge(P.sancak, this.ux, this.uy, boy, kare);
        ust.renk(this.renk, e * kis(b * 2.5)).tur(KAB.TAKIM, 0, this.atis * 0.6).dik(P.sancak, this.ux, this.uy - dus, boy, kare);
      }
    }
    this._flamalar(e);
    if (this.imlec) this._kunyeYer(this.ux, this.uy, this.hedef ? this.hr / MX + 1 : 0.7, this.hedef ? this.asker ? hit.h + 24 + 1.9 * ASILI_B * MX * Math.max(1, this.buy * 0.95) : 0.8 * MY : 2.3 * 1.12 * MX * Math.max(1, this.buy * 0.85), 1.0, this.hedef ? 0.32 * MY : undefined); else this._kunyeUst(r, r);
    this.simge = 's_ordu'; this.dostum = true;
  }

  _warcry(a) {
    const r = a.radius * S;
    this._ilik(r, r); this._dilimler(r); this._kunyeUst(r, r); this.simge = 's_ordu'; this.dostum = true;
  }

  _shieldwall(a) {
    const r = a.radius * S;
    this._ilik(r, r); this._kalkanlar(r); this._kunyeUst(r, r); this.simge = 's_ordu'; this.dostum = true;
  }

  _banner(a) {
    const { alt, ust, P } = this, e = this.e, boy = 1.12 * Math.max(1, this.buy * 0.85), kare = (this.t * 9) % P.sancak.n, x = this.x - 1.15 * MX, y = this.y - 0.2 * MY, rx = a.radiusM * MX, ry = a.radiusM * MY;
    this._ilik(rx, ry); this._kandiller(rx, ry);
    alt.renk(0x000000, 0.5 * e).tur(KAB.GOLGE).golge(P.sancak, x, y, boy, kare);
    ust.renk(this.renk, e).tur(KAB.TAKIM, 0, this.atis * 0.7).dik(P.sancak, x, y - (1 - cik(this.ac)) * MY, boy, kare);
    this._kunyeUst(rx, ry); this.simge = 's_ordu'; this.dostum = true;
  }

  _quake(a) {
    const e = this.e, R = a.radius / LX;
    this._patlak(this.x, this.y, R * (0.7 + 0.3 * zipla(this.ac)), e, 0.78 + 0.6 * this.gece + this.atis * 0.5, this.atis * 0.8);
    this._kunyeUst(R * MX, R * MY); this.simge = 's_kilic'; this.dostum = false;
  }

  /** Üç dalga içten dışa: ortada yarılmış toprak, sonra iki aralıklı kaya dişi halkası; sıcaklık dalga dalga dışa yürür */
  _doom(a) {
    const e = this.e, R = a.radiiM, isi = 0.80 + 0.5 * this.gece + this.atis * 0.6, son = R.length - 1;
    for (let i = 1; i <= son; i++) this._disler(this.x, this.y, R[i], i === son ? 1.10 : 0.86, i === son ? 3.15 : 3.4, e, isi * (0.72 + 0.55 * this._dalga(i)), i);
    this._patlak(this.x, this.y, R[0] * (0.7 + 0.3 * zipla(this.ac)), e, isi * (0.72 + 0.30 * this._dalga(0)), this.atis * 0.8);
    this._kunyeUst((R[son] + 0.5) * MX, (R[son] + 0.8) * MY); this.simge = 's_kilic'; this.dostum = false;
  }

  /** i. dalganın vuruş anı 1, sonra söner */
  _dalga(i) { if (calm?.matches) return 0.4; const f = (this.t * 0.55 - i * 0.16 + 8) % 1; return f < 0.06 ? f / 0.06 : Math.max(0, 1 - (f - 0.06) * 2.6); }

  /** Aralıklı halka: yerde kor yatakları, aralarında yerden fırlamış kaya dişleri. R yarıçap (m), b parçanın boyu, ara iki yatağın ortası (m), no: dizilişin tohumu */
  _disler(x, y, R, b, ara, e, isi, no) {
    const { alt, P } = this, boy = b * Math.max(1, this.buy * 0.92), rx = R * MX, ry = R * MY, n = this._kac(rx, ry, ara * (MX + MY) / 2), coz = this.atis * 0.8, kap = this.bit ? kis(this.e * 1.5) : 1;
    for (let tur = 0; tur < 2; tur++) for (let i = 0; i < n; i++) {
      const s0 = rast(i, no), s1 = rast(i + 31, no), s2 = rast(i + 67, no), w = -Math.PI / 2 + (((i + 1) >> 1) * (i & 1 ? 1 : -1) + (s0 - 0.5) * 0.32 + (tur ? 0.10 : 0)) * TAU / n, c = Math.cos(w), s = Math.sin(w), it = (s1 - 0.5) * 0.30 * b;
      const X = x + c * (rx + it * MX), Y = y + s * (ry + it * MY), q = kis(this.ac * 2.0 - 0.28 * no - 0.35 * s2);      // içteki halka önce yükselir
      if (q <= 0 || !this._ic(X, Y, 220) || suda(X, Y)) continue;
      if (!tur) {
        const k = boy * (0.78 + 0.34 * s2), a = e * kis(q * 1.8);
        alt.renk(0x060302, 0.40 * a).tur(KAB.LEKE, 0, 0, 0.2).elips(X, Y, 1.25 * k * (0.6 + 0.5 * Math.abs(s)), 0, 1.25 * k * (0.6 + 0.5 * Math.abs(c)));
        alt.renk(0xffffff, a).tur(KOR, isi * (0.75 + 0.5 * s1), coz, 0, 0.55).yerde(P.yatak, X, Y, k, w + (s0 - 0.5) * 0.3, k * (0.86 + 0.26 * s0), i & 1);
        continue;
      }
      if (s2 < 0.14) continue;                              // her yatakta diş yok: dizi düzenli bir çit gibi durmasın
      const k = boy * (0.80 + 0.42 * s1), sy = kap * zipla(q), a = e * kis(q * 3), kare = (s0 * 3.99) | 0, ayna = s1 > 0.5;
      alt.renk(0x000000, 0.60 * a).tur(KAB.GOLGE).golge(P.dis, X, Y, k, kare, ayna, Math.max(0.05, sy));
      alt.renk(0xffffff, a).tur(KOR, isi * 0.9, coz, 0, 0.35).dik(P.dis, X, Y, k, kare, ayna, Math.max(0.05, sy));
    }
  }

  // ================================================================ etki alanının sınırı: yeteneğin kendi nesnesi

  /** Dostun alanı içeride ılık bir ışıktır */
  _ilik(rx, ry) { this.alt.renk(0xffb45a, 0.20 * this.e).tur(KAB.LEKE, 2, 0, 0).elips(this.x, this.y, rx / MX, 0, ry / MY); }

  /** Çemberde kaç nesne: aralik dünya pikseli. Uzakta nesne büyür, sayı kademeyle azalır; yakınlaşırken sayı titremez */
  _kac(rx, ry, aralik) { const b = this.buy, k = b < 1.15 ? 1 : b < 1.5 ? 1.3 : b < 2 ? 1.75 : b < 2.6 ? 2.3 : 3; return Math.max(4, Math.round(Math.PI * (rx + ry) / (aralik * k) / 2)) * 2; }

  /** i: tepeden aşağı sıra (öndeki arkadakini örter), iki yandan. Döner: açı; açılış nişanın yönünden iki yana dolanır (this._q) */
  _aci(i, n) {
    const w = -Math.PI / 2 + ((i + 1) >> 1) * TAU / n * (i & 1 ? 1 : -1); let f = Math.abs(w - Math.atan2(this.my, this.mx)) % TAU; if (f > Math.PI) f = TAU - f;
    this._q = kis(this.ac * 2.2 - f / Math.PI * 1.2); return w;
  }

  /** Duvar: yere saplanmış üçerli kalkanlar, yüzleri dışarı */
  _kalkanlar(r) {
    const { alt, P } = this, b = 0.98 * Math.max(1, this.buy * 0.95), n = this._kac(r, r, 96 * 1.0), e = this.e, k = P.kalkan;
    for (let i = 0; i < n; i++) {
      const w = this._aci(i, n), q = this._q, c = Math.cos(w), s = Math.sin(w), x = this.x + c * r, y = this.y + s * r;
      if (q <= 0 || !this._ic(x, y, 160) || suda(x, y)) continue;
      const az = Math.abs(Math.atan2(c, s)) * 57.2958; let kare = 0; while (kare < 7 && az > YUZ[kare]) kare++;
      const dus = (1 - cik(q)) * 0.9 * MY, sy = this.bit ? kis(this.e * 1.4) : 1;
      alt.renk(0x080402, 0.55 * e * q).tur(KAB.LEKE, 0, 0, 0.1).elips(x, y, 0.62 * b, 0, 0.40 * b);
      alt.renk(0x000000, 0.55 * e * q).tur(KAB.GOLGE).golge(k, x, y, b, kare, c < 0, sy);
      alt.renk(this.renk, e * kis(q * 2.5)).tur(KAB.TAKIM, 0, this.atis * 0.7).dik(k, x, y - dus, b, kare, c < 0, sy);
    }
  }

  /** Nara: dışa savrulan toprak dilimleri; komutandan çıkan ses dalgası değdikçe kabarır, ısınır */
  _dilimler(r) {
    const { alt, P } = this, by = Math.max(1, this.buy * 0.9), A = r / MX, B = r / MY, e = this.e, yavas = calm?.matches, coz = this.atis * 0.7;
    for (let tur = 0; tur < 3; tur++) {
      // tur 0 sınır · 1, 2 komutandan sınıra yürüyen iki dalga
      const f = tur ? yavas ? 2 : (this.t * 0.62 + tur * 0.5) % 1 : 1; if (f > 1) continue;
      const m = tur ? 0.22 + 0.70 * f : 1, n = this._kac(r * m, r * m, tur ? 262 : 216), vur = tur ? 0 : yavas ? 0.3 : Math.max(0, 1 - ((this.t * 1.24) % 1) * 2.4), a = tur ? 0.92 * yum(0, 0.18, f) * (1 - yum(0.72, 1, f)) : 1, b = by * (tur ? 0.50 + 0.32 * f : 1.16 + 0.10 * vur);
      for (let i = 0; i < n; i++) {
        const w = this._aci(i, n) + (tur & 1) * TAU / n * 0.5, q = this._q, c = Math.cos(w), s = Math.sin(w), it = tur ? 0 : 0.22 * vur - 0.8 * (1 - cik(q)), nx = c / A, ny = s / B, l = uzun(nx, ny), x = this.x + c * r * m + nx / l * it * MX, y = this.y + s * r * m + ny / l * it * MY;
        if (q <= 0 || !this._ic(x, y, 200) || suda(x, y)) continue;
        const yon = Math.atan2(ny, nx), al = e * a * kis(q * 1.6);
        alt.renk(0x050302, 0.42 * al).tur(KAB.LEKE, 0, 0, 0.2).elips(x + 0.10 * MX, y, 1.15 * b, 0, 1.15 * b);
        alt.renk(0xffffff, al).tur(KOR, (tur ? 0.55 : 0.50 + 0.85 * vur) * (1 + 0.6 * this.gece), coz, 0, 0.55).yerde(P.dilim, x, y, b * (0.94 + 0.12 * ((i * 7) % 5) / 4), yon);
      }
    }
  }

  /** Sancak: tunç kandiller, alevleri yeri ılık aydınlatır */
  _kandiller(rx, ry) {
    const { alt, P } = this, b = 1.32 * Math.max(1, this.buy * 0.92), n = this._kac(rx, ry, 122), e = this.e;
    for (let i = 0; i < n; i++) {
      const w = this._aci(i, n), q = this._q, x = this.x + Math.cos(w) * rx, y = this.y + Math.sin(w) * ry;
      if (q <= 0 || !this._ic(x, y, 160) || suda(x, y)) continue;
      const tit = calm?.matches ? 1 : 0.88 + 0.12 * Math.sin(this.t * 11 + i * 2.3) * Math.sin(this.t * 7.3 + i), sy = zipla(q), a = e * kis(q * 2), al = 0.93 * MY * b * sy;
      alt.renk(0xffa648, 0.42 * a * tit).tur(KAB.LEKE, 2, 0, 0).elips(x, y, 1.35 * b);
      alt.renk(0x070402, 0.55 * a).tur(KAB.LEKE, 0, 0, 0.1).elips(x, y, 0.36 * b);
      alt.renk(0x000000, 0.5 * a).tur(KAB.GOLGE).golge(P.kandil, x, y, b, 0, false, sy);
      alt.renk(0xffffff, a).tur(KAB.ESYA, 1.1 * tit, this.atis * 0.7).dik(P.kandil, x, y, b, (this.t * 9 + i * 1.7) % 4, false, sy);
      alt.renk(0xffb050, 0.55 * a * tit).tur(KAB.LEKE, 2, 0, 0).elips(x, y - al - 0.12 * MY * b, 0.36 * b, 0, 0.56 * b);
    }
  }

  /** Boru: sesin duyulduğu yerin sınırında krallık bezli kazıklar */
  _kaziklar(r) {
    const { alt, P } = this, b = 1.42 * Math.max(1, this.buy * 0.92), n = this._kac(r, r, 168), e = this.e;
    for (let i = 0; i < n; i++) {
      const w = this._aci(i, n), q = this._q, x = this.x + Math.cos(w) * r, y = this.y + Math.sin(w) * r;
      if (q <= 0 || !this._ic(x, y, 160) || suda(x, y)) continue;
      const sy = zipla(q), a = e * kis(q * 2);
      alt.renk(0x070402, 0.58 * a).tur(KAB.LEKE, 0, 0, 0.1).elips(x, y, 0.46 * b);
      alt.renk(0x000000, 0.55 * a).tur(KAB.GOLGE).golge(P.kazik, x, y, b, 0, false, sy);
      alt.renk(this.renk, a).tur(KAB.TAKIM, 0, this.atis * 0.7).dik(P.kazik, x, y, b, 0, false, Math.min(1.1, sy));
    }
  }

  // ================================================================ borunun öbekleri

  /** Yakın duran askerler bir öbektir; öbek kareler arasında yaşar, flaması bir askerden ötekine sıçramaz */
  _obekle(dt) {
    const B = this.B, borulu = this.id === 'rally' && !this.bit; let canli = 0;
    for (const b of B) { b.n = 0; b.sx = b.sy = 0; if (b.live && !b.son) canli++; }
    if (!borulu && !canli) { for (const b of B) if (b.live && (b.k -= dt / 0.10) <= 0) b.live = false; return; }
    const R = 2.5 * Math.max(1, this.buy * 1.15), en = IS_MOBILE || this.buy > 1.35 ? 5 : 9;
    if (borulu) for (const m of this.M) {
      if (!m.live || !m.on || m.tip !== DOST) continue;
      let e = null, d0 = 1e9;
      for (const b of B) if (b.live && !b.son) { const p = (m.x - b.x) / MX, q = (m.y - b.y) / MY, d = p * p + q * q; if (d < d0) { d0 = d; e = b; } }
      if ((!e || d0 > R * R) && canli < en) { for (const b of B) if (!b.live) { e = b; break; } if (e && !e.live) { e.live = true; e.son = false; e.no = m.id; e.x = m.x; e.y = m.y; e.k = 0; e.yer = 0; e.n = 0; canli++; } }
      if (e) { e.n++; e.sx += m.x; e.sy += m.y; }
    }
    for (let i = 0; i < B.length; i++) {
      const b = B[i]; if (!b.live) continue;
      if (!b.n) b.son = true;
      for (let j = 0; j < i && !b.son; j++) { const c = B[j]; if (c.live && !c.son && (canli > en || uzun((b.x - c.x) / MX, (b.y - c.y) / MY) < R * 0.55)) { (b.n < c.n ? b : c).son = true; canli--; } }
      if (b.son) { b.k -= dt / 0.12; if (b.k <= 0) b.live = false; continue; }
      const k = Math.min(1, dt * 6); b.x += (b.sx / b.n - b.x) * k; b.y += (b.sy / b.n - b.y) * k; b.k = Math.min(1, b.k + dt / 0.16);
      if ((b.yer -= dt) <= 0) {                             // flamanın yeri: öbeğin gerisinde, askerlerin en az örttüğü boşluk
        const ilk = !b.k || b.k < 0.2, s = 1.18 * Math.max(1, this.buy * 0.8); b.yer = 0.7 + (b.no % 5) * 0.06; let iyi = 1e9;
        for (let q = 0; q < 7; q++) for (let u = 0; u < 2; u++) {
          const w = Math.atan2(-this.my, -this.mx) + ((q + 1) >> 1) * 0.62 * (q & 1 ? 1 : -1), l = (u ? 1.35 : 0.7) * R / 2.5, X = b.x + Math.cos(w) * l * MX, Y = b.y + Math.sin(w) * l * MY, c = this._ortme(X - 6, Y - 1.95 * s * MY, X + 0.9 * s * MX, Y - 0.9 * s * MY) + q * 0.10 + u * 0.15;
          if (c < iyi) { iyi = c; b.hx = Math.cos(w) * l; b.hy = Math.sin(w) * l; }
        }
        if (ilk) { b.ox = b.hx; b.oy = b.hy; }
      }
      const o = Math.min(1, dt * 5); b.ox += (b.hx - b.ox) * o; b.oy += (b.hy - b.oy) * o;
    }
  }

  _flamalar(e) {
    const { alt, P } = this, s = 1.18 * Math.max(1, this.buy * 0.8), renk = this.renk;
    for (const b of this.B) {
      if (!b.live || !this._ic(b.x, b.y, 260)) continue;
      const q = zipla(b.k), a = e * kis(b.k * 1.8), x = b.x + b.ox * MX, y = b.y + b.oy * MY, kare = (this.t * 9 + (b.no % 8) * 3) % P.flama.n;
      alt.renk(0x070402, 0.5 * a).tur(KAB.LEKE, 0, 0, 0.1).elips(x, y, 0.32 * s);
      alt.renk(0x000000, 0.45 * a).tur(KAB.GOLGE).golge(P.flama, x, y, s, kare, false, q);
      alt.renk(renk, a).tur(KAB.TAKIM, 0, this.atis * 0.7).dik(P.flama, x, y, s, kare, false, q);
    }
  }

  // ================================================================ parçalar

  _ic(x, y, pay) { const v = this.v; return x > v.x - pay && x < v.right + pay && y > v.y - pay && y < v.bottom + pay; }

  /** Yarılmış toprak: gerçek yarıçap r (m) */
  _patlak(x, y, r, a, isi, coz) {
    const g = this.alt, b = r / 2.6;
    g.renk(0x060302, 0.42 * a).tur(KAB.LEKE, 0, 0, 0.45).elips(x, y + 0.05 * MY, r * 1.14);
    g.renk(0xffffff, kis(a * 1.4)).tur(KOR, isi, coz, 0, 1).yerde(this.P.yarik, x, y, b, 0);
    if (this.gece > 0.05) this.ust.renk(0xff7a30, 0.24 * a * this.gece).tur(KAB.LEKE, 2, 0, 0).elips(x, y, r * 1.1);
  }

  /** Dönemli şerit: (x, y)'den (mx, my) yönünde d0..d1 metre. (nx, ny): dokunun 1 m'si enine kaç dünya pikseli. g0, g1: uçlardaki açılma (m) */
  _serit(g, ad, x, y, mx, my, d0, d1, nx, ny, renk, a, g0, g1, kay, tur, isi, coz, akan) {
    const k = this.P[ad], L = SERIT[ad][0], pay = SERIT[ad][1];
    if (d1 - d0 < 0.05 || a < 0.01) return;
    const U = k.uv, du = (U[2] - U[0]) / k.en, ust = -k.ay / MX, al = ust + k.boy, uc = (d) => kis((d - d0) / g0) * kis((d1 - d) / g1);
    g.tur(tur, isi, coz, akan, 1); g._eks(mx, my, false);
    let k0 = this.kes ? kuru(x + mx * d0 * MX, y + my * d0 * MY) : 1;
    for (let d = d0; d < d1 - 0.01;) {
      const s = (((d + kay) % L) + L) % L, adim = Math.min(L - s, d1 - d, this.kes || d - d0 < g0 || d1 - d < g1 + 0.7 ? 0.7 : 1.5), f = d + adim;
      const ax = x + mx * d * MX, ay = y + my * d * MY, bx = x + mx * f * MX, by = y + my * f * MY, k1 = this.kes ? kuru(bx, by) : 1;
      if (k0 + k1 > 0.01 && (this._ic(ax, ay, 260) || this._ic(bx, by, 260))) {
        const w0 = 0.55 + 0.45 * kis((d - d0) / g0), w1 = 0.55 + 0.45 * kis((f - d0) / g0);
        g.renk(renk, a * uc(d) * k0, a * uc(f) * k1);
        Q[0] = ax + nx * ust * w0; Q[1] = ay + ny * ust * w0; Q[2] = bx + nx * ust * w1; Q[3] = by + ny * ust * w1; Q[4] = bx + nx * al * w1; Q[5] = by + ny * al * w1; Q[6] = ax + nx * al * w0; Q[7] = ay + ny * al * w0;
        Q[8] = U[0] + (pay + s) * du; Q[9] = U[1]; Q[10] = U[0] + (pay + s + adim) * du; Q[11] = U[3]; dortgen(g);
      }
      d = f; k0 = k1;
    }
  }

  /** Yolda akan parçalar: yerden az yukarıda, gölgeleriyle. son: uca doğru büyüme */
  _akin(k, boy, ara, hiz, x, y, mx, my, d0, d1, son, tur, renk, a, isi) {
    const g = this.alt, yon = Math.atan2(my, mx), aral = ara * boy, top = d1 - d0;
    if (top < 0.3) return;
    for (let d = ((this.akis * hiz / aral) % 1) * aral; d < top; d += aral) {
      const b = boy * (0.9 + (son - 0.9) * d / top), al = a * kis(d / (0.55 * aral)) * kis((top - d) / (0.35 * aral)), X = x + mx * (d0 + d) * MX, Y = y + my * (d0 + d) * MY;
      if (al < 0.02 || !this._ic(X, Y, 150)) continue;
      g.renk(0x000000, 0.62 * al).tur(KAB.GOLGE, 0.35).yerde(k, X + 0.17 * b * MX, Y + 0.05 * MY, b * 1.04, yon);
      g.renk(renk, al).tur(tur, isi, this.atis * 0.5).yerde(k, X, Y - 0.10 * b * MY, b, yon);
    }
  }

  /** Öbeğin önünden hedefe akan iki küçük ok; ordunun yolu bas metrede başlar, akın oraya girmez */
  _kol(b, a, by, bas) {
    const g = this.alt, k = this.P.okcuk, dx = (this.ux - b.x) / MX, dy = (this.uy - b.y) / MY, uz = uzun(dx, dy), cx = dx / uz, cy = dy / uz, boy = 0.92 * by, ara = 1.45 * by;
    const kalan = bas - ((b.x - this.x) / MX * this.mx + (b.y - this.y) / MY * this.my), top = Math.min(2.9 * by, uz - 1.8, kalan / Math.max(0.3, cx * this.mx + cy * this.my) - 0.5);
    if (top < 1.0) return;
    const yon = Math.atan2(cy, cx);
    for (let d = ((this.akis * 3.2 / ara + (b.no % 5) * 0.2) % 1) * ara; d < top; d += ara) {
      const al = a * kis(d / (0.5 * ara)) * kis((top - d) / (0.7 * ara)), X = b.x + cx * (0.75 + d) * MX, Y = b.y + cy * (0.75 + d) * MY;
      if (al < 0.03 || !this._ic(X, Y, 60)) continue;
      g.renk(0x000000, 0.62 * al).tur(KAB.GOLGE, 0.3).yerde(k, X + 0.13 * boy * MX, Y + 0.05 * MY, boy * 1.03, yon);
      g.renk(this.renk, al).tur(OK, PARILTI, this.atis * 0.5).yerde(k, X, Y - 0.06 * MY, boy, yon);
    }
  }

  /** Menzil: çevrede kazıklar ve aralarında çakılı çentikler. Nişanın yönüne yakın kazık yerden yükselir (acik: radyan, guc: 0..1 görünürlük) */
  _menzil(rx, ry, acik, guc) {
    if (guc < 0.02) return;
    const { alt, P, v } = this, e = this.e * guc, boy = this.buy, w0 = Math.atan2(this.my, this.mx), atla = this.buy > 1.5 ? 2 : 1, n = TAS * 4, X0 = v.x - 140, X1 = v.right + 140, Y0 = v.y - 140, Y1 = v.bottom + 140;
    for (let i = 0; i < n; i++) {
      const w = i / n * TAU, c = Math.cos(w), s = Math.sin(w), x = this.x + c * rx, y = this.y + s * ry;
      if (x < X0 || x > X1 || y < Y0 || y > Y1 || suda(x, y)) continue;
      let f = Math.abs(w - w0) % TAU; if (f > Math.PI) f = TAU - f;
      const yk = acik > 6 ? 1 : 1 - yum(acik * 0.35, acik, f), a = e * (0.35 + 0.65 * yk);
      if (i % 4) { if (atla === 1 && yk > 0.02) { alt.renk(0, 0.5 * a * yk).tur(KAB.GOLGE).yerde(P.centik, x + 0.05 * MX, y + 0.02 * MY, 0.8 * boy, w); alt.renk(0xffffff, a * yk).tur(KAB.ESYA).yerde(P.centik, x, y, 0.8 * boy, w); } continue; }
      if ((i >> 2) % atla) continue;
      const q = kis(yk * 1.2) * zipla(kis(this.ac * 1.5 - f * 0.25)) * (this.bit ? kis(e * 1.6) : 1);
      if (q < 0.06) { alt.renk(0xffffff, a).tur(KAB.ESYA).yerde(P.centik, x, y, 1.05 * boy, w); continue; }
      alt.renk(0x070402, 0.55 * e * q).tur(KAB.LEKE, 0, 0, 0.1).elips(x, y, 0.42 * boy);
      alt.renk(0x000000, 0.55 * e * q).tur(KAB.GOLGE).golge(P.kazik, x, y, boy, 0, false, q);
      alt.renk(this.renk, e * kis(q * 3)).tur(KAB.TAKIM).dik(P.kazik, x, y, boy, 0, false, Math.min(1.12, q));
    }
  }

  /** Yarar görecek dostun ayağındaki damga. Boruyu 20'den çok asker duyunca damgalar küçülür ve soluklaşır: söz okların ve flamaların olur */
  _dostlar() {
    const { alt, P } = this, kal = this.id === 'rally' ? 1 - yum(16, 32, this.say) : 1; this.kal += (kal - this.kal) * (this.ac < 0.3 ? 1 : Math.min(1, this.dt * 8));
    const kat = Math.max(1, this.buy * 0.92) * (0.70 + 0.30 * this.kal), g = this.g * (0.74 + 0.26 * this.kal), renk = this.renk, coz = this.atis * 0.8;
    for (const m of this.M) {
      if (!m.live || m.tip !== DOST || !m.ic) continue;
      const a = g * kis(m.k * 1.6), b = 1.52 * kat * (0.5 + 0.5 * zipla(m.k)), x = m.x, y = m.y + 0.34 * MY;
      alt.renk(0x070402, 0.55 * a).tur(KAB.LEKE, 0, 0, 0.3).elips(x + 0.06 * MX, y + 0.03 * MY, 0.60 * b);
      alt.renk(0, 0.4 * a).tur(KAB.GOLGE, 0.2).yerde(P[m.d], x + 0.08 * MX, y, b * 1.02);
      alt.renk(renk, a).tur(KAB.TAKIM, 0, coz).yerde(P[m.d], x, y - 0.05 * MY, b);
    }
  }

  /** Düşman işaretleri: mühür, tek hedefin pençeleri ve üstünde asılı damga; yapının damgası çatısının üstünde asılıdır */
  _isaretler() {
    const { alt, ust, P } = this, g = this.g, kat = Math.max(1, this.buy * 0.92), sik = 1 - 0.14 * (this.tut ? this.atis : 0), varis = this.id === 'breach' && this.gor;
    for (const m of this.M) {
      if (!m.live || m.tip === DOST || !m.ic) continue;
      const k = cik(m.k), kesin = yum(OLASI, 0.8, m.g), a = g * kis(m.k * 1.6) * (0.62 + 0.38 * kesin);      // yalnız menzilde olan düşmanın mührü sönük, soğuk ve küçüktür: vurulacak olan ondan ayrılır
      const isi = (0.12 + 0.88 * kesin) * (0.55 + 0.45 * m.g + 0.9 * Math.max(0, 1 - m.t / 0.35)) * (1 + 0.8 * this.gece) * (1 + this.atis);
      if (m.tip === YAPI) { this._asili(m, k, a, isi); continue; }
      const yakin = varis ? 1 - yum(1.2, 2.3, uzun((m.x - this.ux) / MX, (m.y - this.uy) / MY)) : 0; m.kg += (1 - 0.36 * yakin - m.kg) * Math.min(1, this.dt * 14);       // varış madalyonunun üstündekiler küçülür
      const iri = m.g > 1.9, r = m.r * kat * m.kg * sik * (0.76 + 0.24 * kesin), s = r / 0.92 * (1 + 0.75 * (1 - k));
      alt.renk(0x050201, 0.6 * a).tur(KAB.LEKE, 0, 0, 0.3).elips(m.x, m.y, r * 1.32);
      alt.renk(0xffffff, a).tur(KOR, isi, 0, 0, 1).yerde(P.muhur, m.x, m.y, s, Math.PI);             // kabzalar gövdenin arkasında, namlular önde görünür
      if (this.gece > 0.05 && !iri) ust.renk(0xff6a24, 0.20 * a * this.gece).tur(KAB.LEKE, 2, 0, 0).elips(m.x, m.y, r * 1.25);
      if (!iri) continue;                                   // tek hedef: üstünde asılı damga, dört yandan kapanan pençe
      this._asili(m, k, a, isi);
      const uz = r + 0.42 * kat + 1.1 * (1 - k) + (calm?.matches ? 0 : 0.09 * Math.sin(this.t * 6.5)), b = 0.95 * kat;
      for (let i = 0; i < 4; i++) {
        const w = i * TAU / 4 + TAU / 8, x = m.x + Math.cos(w) * uz * MX, y = m.y + Math.sin(w) * uz * MY;
        alt.renk(0, 0.6 * a).tur(KAB.GOLGE, 0.3).yerde(P.pence, x + 0.10 * b * MX, y + 0.03 * MY, b, w + Math.PI);
        alt.renk(0xffffff, a).tur(KOR, isi, 0, 0, 1).yerde(P.pence, x, y - 0.06 * MY, b, w + Math.PI);
      }
    }
  }

  /** Asılı kızgın damga, ucu hedefi gösterir; yukarıdan iner, ağır ağır salınır. Yapıda çatının ve seviye rozetinin, askerde can çubuğunun üstünde durur. Borunun hedefi yapıysa çevresinde kaya dişleri ve kor yükselir */
  _asili(m, k, a, isi) {
    const { ust, P } = this, birim = m.tip !== YAPI, tek = m.g > 1.9, b0 = birim ? ASILI_B : tek ? 1.15 : Math.min(1, 0.52 + m.r * 0.24), b = b0 * Math.max(1, this.buy * 0.95) * (1 + 0.5 * (1 - k)), sal = calm?.matches ? 0 : Math.sin(this.t * 3.2 + m.x * 0.01) * 0.07 * MY;
    if (tek && !birim) this._disler(m.x, m.y, m.r * 1.26, 0.70, 1.55, a, isi * 0.72, 0);
    const yk = m.y - m.h - (birim ? 24 : 0) - 1.04 * MX * b - (1 - k) * 1.6 * MY + sal, v = this.v, z = this.z;
    const ek = v.y + (this.ipucu ? 0 : (this.bos.ust - 30) / z * yum(280, 230, Math.abs(m.x - v.centerX) * z)), it = Math.max(0, ek + 0.8 * MX * b - yk) * kis((m.y - ek) * z / 40), y = yk + it, x = m.x + kis(it / 24) * (30 + 0.75 * MX * b);      // ekranın üstüne ya da nişan şeridinin altına girecekse hedefin yanına iner
    ust.renk(0x000000, 0.45 * a).tur(KAB.GOLGE, 0.7).dik(P.asili, x + 5, y + 8, b * 1.05);
    ust.renk(0xffffff, a).tur(KOR, isi * 0.9, this.tut ? 0 : this.atis * 0.8, 0, 0.8).dik(P.asili, x, y, b);
    if (this.gece > 0.05) ust.renk(0xff6a24, 0.18 * a * this.gece).tur(KAB.LEKE, 2, 0, 0).elips(x, y, 1.05 * b, 0, 1.4 * b);
  }

  /** Nişandaki komutanın mızrağı: ucu akkor, gövdesinde sıcak ışık */
  _elde(h, a) {
    const c = h?.cast, N = c?.aim && MIZRAK[c.face], m = N && store.manifest.units[h.uKey];
    if (!m || !h.spr.visible) return;
    const { ust, P } = this, k = Math.abs(h.spr.scaleX), y = c.flip ? -1 : 1, x0 = h.spr.x + (N[0] - m.ax) * k * y, y0 = h.spr.y + (N[1] - m.ay) * k, x1 = h.spr.x + (N[2] - m.ax) * k * y, y1 = h.spr.y + (N[3] - m.ay) * k;
    const yon = Math.atan2((y0 - y1) / MY, (x0 - x1) / MX), n = calm?.matches ? 1 : 0.86 + 0.14 * Math.sin(this.t * 21) * Math.sin(this.t * 13), b = 0.62 * Math.max(1, this.buy * 0.7);
    ust.renk(0xff8a38, 0.55 * a * n).tur(KAB.LEKE, 2, 0, 0).elips(x0, y0, 0.85 * b * 1.5, 0, 0.85 * b * 2.1);
    for (let i = 1; i < 6; i++) ust.renk(0xffa552, 0.30 * a * n * (1 - i / 6)).tur(KAB.LEKE, 2, 0, 0).elips(x0 + (x1 - x0) * i * 0.12, y0 + (y1 - y0) * i * 0.12, 0.34 * b, 0, 0.48 * b);
    ust.renk(0xffffff, a).tur(KOR, 1.7 * n, 0, 0, 1).yerde(P.uc, x0 - (x0 - x1) * 0.02, y0 - (y0 - y1) * 0.02, b, yon);
    for (let i = 0; i < 4; i++) { const q = (this.t * 1.3 + i * 0.27) % 1, r = Math.sin(i * 91.7 + Math.floor(this.t * 1.3 + i * 0.27) * 37.1); ust.renk(0xffb060, a * (1 - q) * 0.95).tur(KAB.LEKE, 2, 0, 0.5).elips(x0 + (r * 0.35 + q * 0.2) * MX, y0 - q * 1.1 * MY, 0.055 * b * (1.4 - q), 0, 0.075 * b * (1.4 - q)); }
  }

  /** Künyenin yarı eni ve yarı boyu, dünya pikseli */
  _kunyeB() { return (IS_MOBILE ? 0.60 : 0.66) / this.z; }

  /** Süren etkilerin kayışları düğmelerin yanından haritaya uzanır (takim.css → .hb-kayis). Yeri yalnız kayış çıkınca ve ekran boyu değişince ölçülür */
  _kayislar() {
    const K = this.K, en = this.scene.scale.width, yeni = en !== this.en; this.en = en; this.sol = this.bos.sol;
    for (let i = 0; i < K.length; i++) {
      const k = K[i], on = k.e.on;
      if (on && (!k.on || yeni)) {
        const b = (k.el = k.el || document.querySelector(`#heroBar [data-ability="${k.id}"]`)), r = b?.getBoundingClientRect(), y = r ? r.top + r.height / 2 : 0;
        k.x = r ? r.left + r.width / 2 + (b.querySelector('.hb-kayis')?.offsetWidth || 0) : 0; k.y0 = y - 23; k.y1 = y + 23;
      }
      k.on = on;
    }
  }

  /** Künye açık bir kayışın altındaysa: pay kayışın ucuna büyür ve yer yeniden seçilir (true). Yana yer yoksa künye kayışın üstüne ya da altına kayar */
  _kayistan(g, X1, Y0, Y1) {
    const K = this.K, v = this.v, z = this.z, B = this.bos; if (this.sol !== B.sol) return false;
    const x = (this.kx - g - v.x) * z, y = (this.ky - v.y) * z; let sag = 0, y0 = y, y1 = y;
    for (let i = 0; i < K.length; i++) { const k = K[i]; if (k.on && x < k.x + 6 && y > k.y0 - 26 && y < k.y1 + 26) { sag = Math.max(sag, k.x + 10); y0 = Math.min(y0, k.y0 - 26); y1 = Math.max(y1, k.y1 + 26); } }
    if (!sag) return false;
    if (v.x + sag / z + g <= X1) { this.sol = sag; return true; }
    for (let tur = 0; tur < K.length; tur++) for (let i = 0; i < K.length; i++) { const k = K[i]; if (!k.on) continue; if (y0 > k.y0 - 26 && y0 < k.y1 + 26) y0 = k.y0 - 26; if (y1 > k.y0 - 26 && y1 < k.y1 + 26) y1 = k.y1 + 26; }      // bitişik kayışlar tek engeldir
    const U = v.y + y0 / z, A = v.y + y1 / z; this.ky = U >= Y0 && (y - y0 <= y1 - y || A > Y1) ? U : Math.min(Y1, A); return false;
  }

  /** Etki alanı olan yetenekte künye alanın dışındadır: askerlerin üstüne gelmez. Önce üst kenar; orada asılı damga varsa ya da ekran yetmezse yan, sonra alt. rx, ry: alanın yarıçapı (dünya pikseli) */
  _kunyeUst(rx, ry) {
    const v = this.v, z = this.z, b = this.bos, g = 0.95 * MX * this._kunyeB(), X0 = v.x + this.sol / z + g, X1 = v.right - b.sag / z - g, Y0 = v.y + b.ust / z, Y1 = v.bottom - b.alt / z; let iyi = 1e9, yer = 0;
    for (let i = 0; i < 4; i++) {                           // üst, sağ, sol, alt
      const x = this.x + (i === 1 ? rx + g + 14 / z : i === 2 ? -rx - g - 14 / z : 0), y = this.y + (i === 0 ? -ry - 46 / z : i === 3 ? ry + 46 / z : 0), X = Math.max(X0, Math.min(X1, x)), Y = Math.max(Y0, Math.min(Y1, y));
      let c = (Math.abs(X - x) + Math.abs(Y - y)) * z + (i ? 40 : 0) - (i === this.yer ? 30 : 0);
      for (const m of this.M) if (m.live && m.tip === YAPI) { const s = Math.min(1, 0.52 + m.r * 0.24) * Math.max(1, this.buy * 0.95) * MX, u = m.y - m.h; if (Math.abs(m.x - X) < g + 0.75 * s && Y + 26 / z > u - 1.9 * s && Y - 26 / z < u + m.h * 0.6) c += 120; }
      if (this.gor && this.id !== 'rally' && Math.abs(this.ux - X) < g + this.ucR * MX && Y + 26 / z > this.uy - (this.ucB || this.ucR) * MY && Y - 26 / z < this.uy + this.ucR * MY) c += 120;      // örnek yolun ucuna binmez
      if (c < iyi) { iyi = c; yer = i; this.kx = X; this.ky = Y; }
    }
    this.yer = yer;
    if (this._kayistan(g, X1, Y0, Y1)) { this._kunyeUst(rx, ry); this.sol = b.sol; }
  }

  /** Künye ucun ötesinde durur: komutanı ve yolu örtmez, görüşten çıkmaz; yandaki düğmelerin ve üstteki nişan şeridinin altına girmez. yan: yol yataysa künyenin kalkacağı pay.
   *  Uç görüşün dışındaysa kenarda, yolun YANINDA bekler. r: ucun yarıçapı (m), boylu: uçta dikilen nesnenin boyu (dünya pikseli), en: yolun yarı eni (m) */
  _kunyeYer(x, y, r, boylu, en, yan = 0.4 * boylu) {
    const v = this.v, z = this.z, b = this._kunyeB(), g = 0.95 * MX * b, l = uzun(this.mx * MX, this.my * MY), dx = this.mx * MX / l, dy = this.my * MY / l;
    const B = this.bos, X0 = v.x + this.sol / z + g, X1 = v.right - B.sag / z - g, Y0 = v.y + B.ust / z, Y1 = v.bottom - B.alt / z;
    let X = x + dx * (r * MX + g + 8 / z), Y = y + dy * (r * MY + 30 / z) - boylu * Math.max(0, -dy) - (1 - Math.abs(dy)) * yan;
    const ax = this.x, ay = this.y, f = Math.min(1, X > X1 ? (X1 - ax) / (X - ax) : X < X0 ? (X0 - ax) / (X - ax) : 1, Y > Y1 ? (Y1 - ay) / (Y - ay) : Y < Y0 ? (Y0 - ay) / (Y - ay) : 1);
    if (f < 1 && f > 0) {
      const px = ax + (X - ax) * f, py = ay + (Y - ay) * f, nx = -dy, ny = dx, pay = (Math.abs(nx) * g + Math.abs(ny) * 24 / z + en * (Math.abs(nx) * MX + Math.abs(ny) * MY) * Math.max(1, this.buy * 0.62) + 12 / z) * kis((1 - f) * 8); let iyi = -1e9;
      for (let i = 0; i < 2; i++) {                         // iki yandan, görüşe sığdırılınca yoldan daha uzak kalanı; eşitse üstteki
        const u = (ny < 0 ? 1 : -1) * (i ? -1 : 1), ek = ny * u < 0 ? 0.55 * boylu * Math.abs(ny) * kis((1 - f) * 8) : 0, qx = Math.max(X0, Math.min(X1, px + nx * (pay + ek) * u)), qy = Math.max(Y0, Math.min(Y1, py + ny * (pay + ek) * u)), d = ((qx - px) * nx + (qy - py) * ny) * u + (i ? 0 : pay * 0.25) - ek;
        if (d > iyi) { iyi = d; X = qx; Y = qy; }
      }
    }
    this.kx = Math.max(X0, Math.min(X1, X)); this.ky = Math.max(Y0, Math.min(Y1, Y));
    if (this._kayistan(g, X1, Y0, Y1)) { this._kunyeYer(x, y, r, boylu, en, yan); this.sol = B.sol; }
  }

  /** Künye: kaç kişiye değecek. Ekranda sabit boydadır, yerine yumuşak kayar */
  _kunye() {
    const { ust, P } = this, a = this.kg * kis((this.g - 0.2) / 0.6), n = Math.min(99, this.say), b = this._kunyeB() * (1 + 0.22 * this.pop * this.pop) * (0.7 + 0.3 * cik(this.kg));
    if (this.KX !== this.KX || uzun(this.kx - this.KX, this.ky - this.KY) * this.z > 700) { this.KX = this.kx; this.KY = this.ky; }
    const q = 1 - Math.exp(-this.dt * 26); this.KX += (this.kx - this.KX) * q; this.KY += (this.ky - this.KY) * q;
    if (a < 0.02) return;
    const X = this.KX, Y = this.KY, dostum = this.dostum, simge = P[this.simge];
    ust.renk(0x000000, 0.55 * a).tur(KAB.GOLGE, 0.5).dik(P.rozet, X + 3 / this.z, Y + 4 / this.z, b * 1.02);
    ust.renk(n ? (dostum ? koyu(this.renk) : 0xc23a1c) : 0x5c5856, a).tur(KAB.TAKIM).dik(P.rozet, X, Y, b);
    ust.renk(n ? 0xffffff : 0x8c8a88, a).tur(KAB.ESYA).dik(simge, X - 0.42 * MX * b, Y, b * (dostum ? 0.92 : 1.05));
    const onlar = n >= 10 ? Math.floor(n / 10) : -1;
    if (onlar >= 0) { ust.dik(P[RAKAM[onlar]], X + 0.10 * MX * b, Y, b); ust.dik(P[RAKAM[n % 10]], X + 0.44 * MX * b, Y, b); } else ust.dik(P[RAKAM[n]], X + 0.26 * MX * b, Y, b * 1.1);
  }
}

/** Tuğun dikilebileceği yerler, m: madalyonun ortası, arka kenarı, iki yanı */
const TUG = [0, -0.15, 0, -1.05, -1.0, -0.35, 1.0, -0.35, -0.7, -0.95, 0.7, -0.95];

const MESALE = [1.08, 0.96, 0.80];
/** Gece ışığı: kat, var olan ışığı çoğaltır; taban, sıcak meşale rengine çeker */
function mesale(g, kat, taban) { const O = g.ortam; for (let i = 0; i < 3; i++) O[i] = (O[i] + (MESALE[i] - O[i]) * taban) * (1 + kat * MESALE[i]); }
const NOKTA = { x: 0, y: 0 };
const RAKAM = ['r0', 'r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8', 'r9'];
