// Harita karolarının ve gökyüzü dokularının ayrı iş parçacığı (mapTiles.js, scene/world.js).
//   karoCoz(url)  indirir, çözer, yatay şeritlere böler: ana iş parçacığı her karede bütçesi kadar şerit yükler.
//                 Şerit ham bayttır (alfayla çarpılmış RGBA): tarayıcı yüklerken biçim çevirmez, yükleme yarı süreye iner
//                 kara istenirse haritanın kabaca nerede tam opak olduğunu da çıkarır (orada deniz çizilmez)
//   havaPisir()   bulut gölgesi, gece sisi ve mevsim geçişinin benek deseni (açılışta oyunu ~0,2 sn tutuyordu)
// Dosya ana tarafta da yüklenir: iş parçacığı açılamazsa aynı işlevler orada çalışır.
import { SHADE_N, cloudField } from './weather.js';

const SERIT = 208;              // şerit yüksekliği (px): 1924 px'lik karoda 1,6 MB
const ISCI = typeof document === 'undefined';
if (ISCI && !self.OffscreenCanvas) throw new Error('OffscreenCanvas yok');      // ana taraf işi kendi yapar

function tuval(w, h) {
  const c = ISCI ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  return c.getContext('2d', { willReadFrequently: true });
}

export const KARA_W = 128, KARA_H = 80;

function karaBul(b) {
  const c = tuval(KARA_W, KARA_H), out = new Uint8Array(KARA_W * KARA_H);
  c.imageSmoothingQuality = 'high';
  c.drawImage(b, 0, 0, KARA_W, KARA_H);
  const d = c.getImageData(0, 0, KARA_W, KARA_H).data;
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3] >= 254 ? 1 : 0;
  return out;
}

let seritTuval = null;

function seritle(b) {
  const w = b.width, out = [];
  if (seritTuval?.canvas.width !== w) { seritTuval = tuval(w, SERIT); seritTuval.globalCompositeOperation = 'copy'; }
  for (let y = 0; y < b.height; y += SERIT) {
    seritTuval.drawImage(b, 0, -y);
    const d = seritTuval.getImageData(0, 0, w, Math.min(SERIT, b.height - y)).data;
    for (let i = 3; i < d.length; i += 4) {
      const a = d[i];
      if (a === 255) continue;
      d[i - 3] = d[i - 3] * a / 255; d[i - 2] = d[i - 2] * a / 255; d[i - 1] = d[i - 1] * a / 255;
    }
    out.push(d);
  }
  return out;
}

export async function karoCoz(url, signal, kara) {
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const b = await createImageBitmap(await r.blob());
  const out = { w: b.width, h: b.height, serit: seritle(b), kara: kara ? karaBul(b) : null };
  b.close();
  return out;
}

/** Döşenen alanı yumuşatır (üç geçiş, r örnek yarıçap): kenarlar taşınca karşı kenardan sürer */
function yumusat(F, N, r) {
  let a = Float32Array.from(F), b = new Float32Array(N * N);
  for (let g = 0; g < 6; g++) {
    const dx = g & 1 ? 0 : 1, dy = 1 - dx;
    for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++, k++) {
      let t = 0;
      for (let q = -r; q <= r; q++) t += a[((y + q * dy + N) % N) * N + ((x + q * dx + N) % N)];
      b[k] = t / (2 * r + 1);
    }
    [a, b] = [b, a];
  }
  return a;
}

/**
 * Bulut gölgesi: döşenen tek desen (weather.js), komutan gözündeki gölgeyle aynı yerdedir. Kuşbakışında örtünün ince
 * kıvrımları denizde kenarı belirgin yağ lekesi gibi duruyordu: burada yalnız iri kütlesi kalır, kenarı geniş geçişlidir.
 */
function bulutGolgesi() {
  const N = SHADE_N, S = N * 2, F = yumusat(cloudField(), N, 3), img = new ImageData(S, S), d = img.data;
  for (let y = 0, o = 0; y < S; y++) for (let x = 0; x < S; x++, o += 4) {
    const u = x / 2, v = y / 2, i = u | 0, j = v | 0, a = u - i, b = v - j, i1 = (i + 1) % N, j1 = (j + 1) % N;
    const f = ((F[j * N + i] * (1 - a) + F[j * N + i1] * a) * (1 - b) + (F[j1 * N + i] * (1 - a) + F[j1 * N + i1] * a) * b) / 255;
    const t = Math.min(1, Math.max(0, (f - 0.46) / 0.44));
    d[o] = 7; d[o + 1] = 16; d[o + 2] = 28; d[o + 3] = 255 * t * t * (3 - 2 * t);
  }
  return img;
}

/**
 * Gece sis bulutu: alan-bükülmeli fBm gürültüsünden yumuşak, tüylü kenarlı kütle (v: çeşit).
 * Yoğun gövde koyu arduvaz-lacivert, üst kenarlar ay ışığıyla hafif aydınlanır → hacimli ama beyaza yanmaz.
 */
function geceSisi(v) {
  const W = 512, H = 288, img = new ImageData(W, H), out = img.data;
  const G = 64, grid = new Float32Array(G * G);
  let seed = 9001 + v * 7919;
  for (let k = 0; k < grid.length; k++) { seed = (seed * 16807) % 2147483647; grid[k] = seed / 2147483647; }
  const g = (a, b) => grid[((b & (G - 1)) * G) + (a & (G - 1))];
  const vn = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), w = yf * yf * (3 - 2 * yf);
    const a0 = g(xi, yi) + (g(xi + 1, yi) - g(xi, yi)) * u;
    const a1 = g(xi, yi + 1) + (g(xi + 1, yi + 1) - g(xi, yi + 1)) * u;
    return a0 + (a1 - a0) * w;
  };
  const fbm = (x, y) => { let s = 0, a = 0.5, f = 1; for (let o = 0; o < 5; o++) { s += a * vn(x * f, y * f); f *= 2.03; a *= 0.5; } return s; };
  const dens = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const nx = x / W, ny = y / H;
    // Alan bükme: tüylü, akışkan sis kıvrımları
    const wx = fbm(nx * 3 + 11 + v, ny * 3) * 1.6, wy = fbm(nx * 3 + 4, ny * 3 + 7 + v) * 1.6;
    const n = fbm(nx * 4.2 + wx, ny * 4.2 + wy);
    // Yumuşak elips maske (alt kenar biraz daha düz → bulut tabanı)
    const dx = (nx - 0.5) / 0.48, dy = (ny - 0.54) / (ny > 0.54 ? 0.40 : 0.46);
    dens[y * W + x] = Math.max(0, (n - 0.30) * 2.1) * Math.pow(Math.max(0, 1 - (dx * dx + dy * dy)), 0.85);
  }
  for (let y = 0, k = 0; y < H; y++) for (let x = 0; x < W; x++, k++) {
    const d = dens[k], t = Math.min(1, d), a = t * t * (3 - 2 * t), off = k * 4;
    // Üst kenar ay ışığı: yukarıdaki yoğunluk düşükse kenar aydınlanır
    const rim = Math.max(0, Math.min(1, (d - (y > 10 ? dens[k - 10 * W] : 0)) * 2.4)) * (1 - t * 0.5);
    // Ay ışığında sis: koyu denizin üstünde okunması için denizden açık, soğuk gri-mavi (gövde koyu, kenar aydınlık)
    out[off] = 62 + rim * 96 + (1 - t) * 22;
    out[off + 1] = 74 + rim * 100 + (1 - t) * 24;
    out[off + 2] = 102 + rim * 104 + (1 - t) * 26;
    out[off + 3] = Math.round(a * 235);
  }
  return img;
}

export async function havaPisir() {
  const [golge, ...sis] = await Promise.all([bulutGolgesi(), geceSisi(0), geceSisi(1), geceSisi(2)].map((i) => createImageBitmap(i)));
  return { golge, sis, benek: cloudField() };
}

if (ISCI) {
  const surer = new Map();
  self.onmessage = async ({ data: { id, url, kara, birak, geri } }) => {
    if (geri) return;                               // yüklenmiş şeridin belleği: burada toplanır
    if (birak) { surer.get(id)?.abort(); return; }
    const ac = new AbortController();
    surer.set(id, ac);
    try {
      const v = await (url ? karoCoz(url, ac.signal, kara) : havaPisir());
      self.postMessage({ id, v }, v.serit?.map((s) => s.buffer) || [v.golge, ...v.sis]);
    } catch (e) { self.postMessage({ id, hata: String(e?.message || e) }); }
    surer.delete(id);
  };
}
