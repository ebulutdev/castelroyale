// Komutan gözü — sinematik dalış: kuşbakışından komutanın gözüne 0,82–0,95 sn; kareler seyrekleştikçe kısalır.
//
// Saat ilk kare çizildikten sonra başlar ve gerçek süreyle ilerler (index.js → prepare ilk çizimin bitmesini bekler). Tek bir
// uzun kare yolu atlatmaz: bir karede en çok STEP_MAX (kareler hep seyrekse ortalama kare süresi) kadar ilerlenir. Kart kareyi SLOW_MS'den uzun sürede çiziyorsa yol
// gösterilmez, göz görüntüsü kuşbakışının üstünde kısa bir geçişle belirir.
//
// İlk kare Phaser'ın son karesiyle hizalıdır: 45° yükseklik, dar görüş açısı (paralele yakın), aynı merkez ve ölçek. 3B tuval
// kısa bir geçişle 2B'nin üstünde belirir; aynı anda kamera komutana yaklaşırken görüş açısı açılır (dolly-zoom) ve arkasından
// göz hizasına süzülür. Son kare camera.js'in göz pozudur, sıçrama olmaz.
//
// Başlangıçta görüntü çok uzaktan (yüzlerce metre, 1,5°) bakılmış gibidir: 2B'nin paralel izdüşümüyle örtüşür. Kameranın
// kendisi ise yakında durur ve aradaki fark izdüşüm matrisine eklenir; sis, ayrıntı kademesi ve kırpma hesapları bozulmaz.
//
// Kamera bir ODAK noktasının çevresinde tanımlıdır: konum = odak − bakış × uzaklık. Odak, ekran ortasından komutanın gözüne
// kayar; uzaklık 0'a iner. Böylece komutan yol boyunca kadrajda kalır ve bitişte poz kendiliğinden göze eşitlenir.
// Yön, sapma ve yükseliş ayrı ayrı en kısa yaydan döner: tek kuaterniyon slerp ufku yana yatırıyordu.
import * as THREE from '../../vendor/three.module.js';
import { fp, MODE } from './state.js';
import { lx2x, ly2z, angDiff } from './coords.js';
import { eyePose, writePose, NEAR, FAR } from './camera.js';
import { clamp, clamp01, lerp, smoothstep } from './mathpool.js';
import { loadPack } from './pack.js';
import { clothTone } from './units_mat.js';
import structures from './structures.js';
import motion from './motion.js';

const EL0 = -Math.PI / 4;              // kuşbakışı yükselişi
const FOV0 = 1.5;                      // derece; kuşbakışıyla köşe farkı tan(FOV0 / 2) ≈ %1,3
const FADE_MS = 160, FADE_STEP = 0.25; // 2B → 3B geçişi; bir karede saydamlığın en büyük adımı
const FADE_K = 0.22;                   // geçiş bitmeden yolun en çok bu kadarı alınır: iki görüntü hizalıyken karışsın
const STEP_MAX = 1 / 15;               // sn: beklenmedik uzun bir karede yolda en çok ilerleme
const SLOW_MS = 150;                   // ilk karenin ekran kartındaki süresi bunu aşarsa yalnız geçiş
// Varış yolları [eğim, yandan dolanma (radyan), dar], beğeni sırasıyla: ilk engelsiz olan, yoksa engele en az değen seçilir.
// Komutanın arkasında yapı, ağaç ya da yamaç varsa kamera daha dik iner ya da omzun yanından dolanır. dar = 1: sırtı
// duvara dayalıysa önce göze kapanır, bakış ondan sonra ufka kalkar.
const APPROACH = [[0.2, 0, 0], [0.42, 0, 0], [0.3, 0.7, 0], [0.3, -0.7, 0], [0.65, 0, 0], [0.55, 0.9, 0], [0.55, -0.9, 0], [0.9, 0, 0],
  [0.4, 1.5, 0], [0.4, -1.5, 0], [0.75, 0, 1], [0.6, 1.1, 1], [0.6, -1.1, 1], [1.05, 0, 1], [0.9, 1.5, 1], [0.9, -1.5, 1], [1.4, 0, 1]];
const SAMPLES = 36, CLEAR = 0.5, PICK_MS = 1.5;     // PICK_MS: yol seçiminin bir karede tuttuğu süre
const NEAR_TREE = 45;                  // kamera daha uzakta ağaç boyunun üstündedir
const TREE_H = 1.6, TREE_R = 0.6;      // ağacın boyu ve taç yarıçapı, ölçeğinin katı (harita paketinden ölçüldü)

const eye = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 72 };
const now = { ...eye, back: 0, size: 1 };           // back: görüntünün, kameranın durduğu yerin kaç m gerisinden bakılmış sayıldığı
const from = { x: 0, z: 0, size: 20, reach: 40 };   // başlangıç kadrajı: odak, görünen yükseklik (m), kameranın en çok uzaklığı
let forest = [], cam = null, body = null;
const trees = [];                                   // çevredeki ağaçlar: [x, z, tepe y, yarıçap]
let active = false, k = 0, last = 0, pace = 0, alpha = 0, direct = false, path = APPROACH[0], swing = 0;     // pace: kare süresinin ortalaması (sn)
let way = 0, least = Infinity;                      // yol seçimi: sıradaki aday, şimdiye kadarki en az değme

/** Kübik bezier zamanlama eğrisi (x1, y1, x2, y2), CSS'teki gibi */
function bezier(x1, y1, x2, y2, x) {
  let t = x;
  for (let i = 0; i < 6; i++) {
    const u = 1 - t, f = 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t - x;
    const d = 3 * u * u * x1 + 6 * u * t * (x2 - x1) + 3 * t * t * (1 - x2);
    if (Math.abs(d) < 1e-5) break;
    t = clamp01(t - f / d);
  }
  const u = 1 - t;
  return 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t;
}

function stop(ctx) {
  active = false;
  ctx.canvas.style.opacity = '';
  body.visible = false;
  ctx.post.blur = ctx.post.alan = 0;
}

/** Yolun k (0..1) anındaki pozu; eye ve from'dan hesaplar. Odağa uzaklığı (m) döner */
function poseAt(k, way, out) {
  const arrive = way[0], side = way[1], tight = way[2];
  const s = bezier(0.42, 0, 0.45, 1, k);                 // yavaş kalkış, hızlı iniş, yumuşak varış
  const aim = bezier(0.42, 0, 0.3, 1, clamp01(k * 1.25));   // odak ekranın ortasından komutana önce kayar
  const open = bezier(0.45, 0, 0.35, 1, clamp01(k * 1.12));
  const turn = smoothstep(0.05, 0.95, s), last = smoothstep(0.75 + 0.1 * tight, 1, s), close = tight ? smoothstep(0.45, 0.88, s) : last;
  out.fov = lerp(FOV0, eye.fov, open);
  // Görünen yükseklik (m) geometrik küçülür; uzaklık ondan ve o anki açıdan çıkar (dolly-zoom)
  const size = from.size * Math.pow(1.6 / from.size, s) * (1 - close * close);
  const far = size / (2 * Math.tan(out.fov * Math.PI / 360)), d = Math.min(far, from.reach);
  out.back = far - d; out.size = size;
  out.yaw = swing * turn + side * smoothstep(0.1, 0.6, s) * (1 - smoothstep(0.66 + 0.12 * tight, 1, s));
  // Yükseliş önce varış eğimine, en sonda gözün kendi eğimine iner
  out.pitch = lerp(lerp(EL0, -arrive, smoothstep(0.05, 0.8, s)), eye.pitch, last);
  out.roll = eye.roll * last;
  const cp = Math.cos(out.pitch);
  out.x = lerp(from.x, eye.x, aim) + Math.sin(out.yaw) * cp * d;
  out.y = eye.y * aim - Math.sin(out.pitch) * d;
  out.z = lerp(from.z, eye.z, aim) + Math.cos(out.yaw) * cp * d;
  return d;
}

function writeCamera(d) {
  if (!now.back) { writePose(cam, now, clamp(d * 0.02, NEAR, 1), FAR); return; }
  writePose(cam, now, now.back + 1, now.back + FAR);
  const e = cam.projectionMatrix.elements;               // P × ötele(0, 0, −back)
  for (let i = 0; i < 4; i++) e[12 + i] -= now.back * e[8 + i];
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  cam.fov = Math.atan(now.size / 2 / d) * 360 / Math.PI;     // modüllerin ayrıntı hesabı için: durduğu yerden eşdeğer açı
}

/** Bu yolda kameranın yapı, ağaç ya da yamaç içinde kaldığı örnek sayısı */
function hits(ground, way) {
  let n = 0;
  for (let i = 1; i < SAMPLES; i++) {
    if (poseAt(i / SAMPLES, way, now) < 0.45) break;
    const { x, y, z } = now;
    if (y > 14) continue;
    if (ground && ground.height(x, z) + 0.3 > y) n++;
    if (structures.topAt(x, z, 0.25) + 0.15 > y || motion.rockTop(x, z, 0.25) + 0.15 > y) n++;
    for (const t of trees) if (y < t[2] && Math.hypot(t[0] - x, t[1] - z) < t[3]) { n++; break; }
  }
  return n;
}

/** Yol seçimi geçiş karelerine yayılır: yolların başlangıcı aynıdır, seçim yola çıkmadan biter */
function choosePath(ground) {
  for (const t0 = performance.now(); way < APPROACH.length && performance.now() - t0 < PICK_MS;) {
    const n = hits(ground, APPROACH[way]);
    if (n < least) { least = n; path = APPROACH[way]; }
    way = n ? way + 1 : APPROACH.length;
  }
}

/** Kamerayı yerin en az CLEAR üstünde tutar; sınıra yaklaşırken yumuşar, kırılma yapmaz */
function liftOff(y, ground) {
  const d = y - ground - CLEAR, w = 0.45;
  return d >= w ? y : ground + CLEAR + (d <= -w ? 0 : (d + w) ** 2 / (4 * w));
}

/**
 * Komutanın dışarıdan görünen gövdesi: yalnız dalış sırasında, durağan duruşta tek düz ağ (units.js kendi komutanımızı
 * çizmez, viewmodel.js göz hizasını çizer). İskelet pozu bir kez işlemcide uygulanır.
 */
const GREY = [2.5, 5.7, 12.4];      // komutanın atı kır dondur (units_mat.js uCoat); 140: at derisinin malzeme kodu
function buildBody(pack, color) {
  const n = pack.meta.units.commander, get = (k) => pack.get(`commander.lo.${k}`);
  const src = get('pos'), nrm = get('nrm'), col = get('col'), ext = get('ext'), bones = pack.get('commander.anim');
  const N = src.length / 3, P = new Float32Array(N * 3), Q = new Float32Array(N * 3), C = new Float32Array(N * 3);
  const k = n.lo.ext / 32767, lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const base = n.clips.idle.at * n.bones.length * 12, team = clothTone(new THREE.Color(color)), rgb = [team.r, team.g, team.b];
  for (let i = 0; i < N; i++) {
    const m = base + ext[i * 4] * 12, a = i * 3;
    const lum = ext[i * 4 + 3] ? Math.min(1.7, (0.2126 * lin(col[a]) + 0.7152 * lin(col[a + 1]) + 0.0722 * lin(col[a + 2])) / 0.121) : -1;
    for (let r = 0; r < 3; r++) {
      const o = m + r * 4;
      P[a + r] = (bones[o] * src[a] + bones[o + 1] * src[a + 1] + bones[o + 2] * src[a + 2]) * k + bones[o + 3];
      Q[a + r] = bones[o] * nrm[a] + bones[o + 1] * nrm[a + 1] + bones[o + 2] * nrm[a + 2];
      C[a + r] = lum < 0 ? lin(col[a + r]) * (ext[i * 4 + 2] === 140 ? GREY[r] : 1) : rgb[r] * lum;
    }
    if (!nrm[a] && !nrm[a + 1] && !nrm[a + 2]) Q[a + 1] = 1;     // sıfır normal = NaN renk (bloom'da kara leke)
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(Q, 3));
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.setIndex(new THREE.BufferAttribute(get('idx'), 1));
  g.normalizeNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, transparent: true }));
  mesh.name = 'fpDalışGövdesi';
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.visible = false;
  return mesh;
}

export default {
  name: 'dive',

  async init(ctx) {
    const [map, unit] = await Promise.all([loadPack(`assets/fp/map_${ctx.store.mapId}.kfp`), loadPack('assets/fp/unit_commander.kfp')]);
    forest = map.meta.trees || [];
    body = buildBody(unit, ctx.store.players?.[ctx.store.myPlayerId]?.color || '#2e86de');
    ctx.root.add(body);
  },

  enter(ctx) {
    cam = ctx.camera;
    active = true; k = last = alpha = way = pace = 0; least = Infinity; path = APPROACH[0];
    const v = ctx.store.scene?.fpView?.();
    eyePose(ctx, eye);
    if (v) {
      from.x = lx2x(v.centerX); from.z = ly2z(v.centerY); from.size = v.height / v.pxPerMeter;
    } else { from.x = eye.x; from.z = eye.z; from.size = 20; }
    from.reach = Math.max(40, from.size * 0.6 + 6);      // kadrajın alt kenarındaki yer kameranın önünde kalsın
    swing = angDiff(eye.yaw, 0);
    trees.length = 0;
    for (const [x, z, t] of forest) {                    // flora.js mevsimle değiştirir
      if (Math.abs(x - eye.x) < NEAR_TREE && Math.abs(z - eye.z) < NEAR_TREE) trees.push([x, z, (ctx.ground?.height(x, z) ?? 0) + TREE_H * t + 0.15, TREE_R * t + 0.15]);
    }
    ctx.canvas.style.opacity = '0';
  },

  update(ctx) {
    if (!active) return;
    if (fp.mode !== MODE.ENTERING) { stop(ctx); return; }
    eyePose(ctx, eye);                                   // komutan dönüyor ya da kayıyorsa hedef de onunla gider
    swing += angDiff(eye.yaw, swing);
    if (!last) {                                         // ilk kare görünmeden çizilir, saat ondan sonra başlar
      last = fp.now;
      writeCamera(poseAt(0, path, now));
      return;
    }
    if (!alpha) {
      direct = ctx.firstDrawMs > SLOW_MS;
      pace = clamp(ctx.firstDrawMs / 1000, 1 / 60, STEP_MAX);
      last = fp.now - 1000 / 60;                         // hazırlıkta geçen süre yoldan sayılmaz
    }
    const dt = (fp.now - last) / 1000;
    last = fp.now;
    if (alpha < 1) {
      alpha = Math.min(1, alpha + Math.min(dt * 1000 / FADE_MS, FADE_STEP));
      ctx.canvas.style.opacity = alpha < 1 ? alpha.toFixed(3) : '';
    } else if (direct) k = 1;
    if (!direct) {
      choosePath(ctx.ground);
      const step = Math.min(dt, Math.max(STEP_MAX, pace));
      pace += (Math.min(dt, 0.5) - pace) * 0.3;
      const dur = (0.82 + 0.13 * Math.abs(swing) / Math.PI) * (1 - 0.4 * smoothstep(0.024, 0.06, pace));
      k = Math.min(1, k + step / dur);
      if (alpha < 1) k = Math.min(k, FADE_K * alpha);
    }
    if (k >= 1) {
      stop(ctx);
      ctx.arrive();                                      // bu karenin pozunu artık camera.js yazar
      return;
    }
    if (direct) { writePose(cam, eye); return; }
    const d = poseAt(k, path, now);
    if (ctx.ground && !now.back) now.y = liftOff(now.y, ctx.ground.height(now.x, now.z));
    writeCamera(d);
    const p = fp.p;                                      // gövde, kamera içine girmeden erir
    body.material.opacity = smoothstep(1.5, 2.3, d);
    body.visible = d > 1.5;
    body.position.set(p.x, p.y, p.z);
    body.rotation.y = p.yaw;
    ctx.post.blur = 0.55 * smoothstep(0.2, 0.5, k) * (1 - smoothstep(0.62, 0.95, k));
    ctx.post.alan = 0.8 * smoothstep(0.55, 0.78, k) * (1 - smoothstep(0.86, 1, k)); ctx.post.odak = Math.max(d, 1.2);      // yere inerken komutan net, çevre yumuşak
  },

  exit: stop,

  dispose() {
    body.removeFromParent();
    body.geometry.dispose(); body.material.dispose();
    body = null; forest = [];
  },
};
