// Komutan gözü: karede bellek ayırmayan geçici değerler, efekt havuzu ve küçük matematik yardımcıları.
import { Vector3, Quaternion, Matrix4, Color, Euler } from '../../vendor/three.module.js';

const fill = (n, T) => Array.from({ length: n }, () => new T());
const sets = new Map();

/**
 * Modüle özel geçici değer kümesi: { v: [8 Vector3], q: [4 Quaternion], m: [4 Matrix4], c: [4 Color], e: [2 Euler] }.
 * Her modül KENDİ adıyla ister ki iç içe çağrılarda birbirinin değerini ezmesin:
 *   const { v: [v1, v2], q: [q1], m: [m1] } = scratch('motion');   // modül düzeyinde, bir kez
 */
export function scratch(name) {
  let s = sets.get(name);
  if (!s) sets.set(name, (s = { v: fill(8, Vector3), q: fill(4, Quaternion), m: fill(4, Matrix4), c: fill(4, Color), e: fill(2, Euler) }));
  return s;
}

/**
 * HAVUZLAR: karede, pakette ya da olayda yaratılıp yok edilen her şey için. Kurulumda bir kez ayrılır, dolunca en eskisi geri kullanılır.
 *
 *   ne                                          hangisi
 *   parçacık, mermi, iz, halka (göz modu)       Pool (aşağıda): sayılar Float32Array'de, tek çizim çağrısı
 *   yuvası kalıcı nesne isteyen (mesh, yazı)     Pool'un make'i: pool.items[i] yok edilmez, gizlenir (visible = false)
 *   ekran kartında yaşayan (atılıp unutulan)     juice.js → Stream: yazılınca bir kez yüklenir, karede işlemci işi yok
 *   ses                                         audio.js → createDesk: 12 + 6 + 6 sabit yuva
 *   kuşbakışı (Phaser)                          ../worldfx.js → SlotPool, QuadGfx. BU DOSYA KUŞBAKIŞINDAN ALINMAZ: three.js'i de indirtir.
 *
 * Karede çalışan kodun ayırmaması için:
 *   - [], {}, () =>, `…`, dizi yayma, map/filter, Map/Set üstünde for…of yok; değişen yazıyı yalnız değişince kur.
 *   - Ondalıklı sayı da ayırır: modül değişkenine (let x) yazmak ve satır içine alınmayan işleve vermek/döndürmek ~12 bayt.
 *     Sık yazılanı tek nesnenin alanında ya da Float32Array'de tut; uzak olayı önce tam sayıyla ele.
 *   - Math.random ve Math.hypot yerine juice.js'teki rnd ve buradaki hypot.
 * Boyut: en yoğun andaki sayı × ömür. Dolduğu görünüyorsa sayıyı değil ömrü kıs.
 *
 * Sabit boyutlu halka havuz. Yuva doluysa en eskisinin üstüne yazar; hiçbir yolda bellek ayırmaz.
 *   const sparks = new Pool(256, { pos: 3, vel: 3 });          // alanlar: sparks.pos, sparks.vel (Float32Array)
 *   const i = sparks.spawn(0.6);  sparks.pos[i * 3] = x; ...   // 0.6 sn yaşar
 *   sparks.update(fp.dt);
 *   for (let i = 0; i < sparks.cap; i++) if (sparks.life[i] > 0) { const t = sparks.age[i] / sparks.life[i]; ... }
 * make verilirse her yuvanın kalıcı nesnesi items[i] olur (örn. mermi mesh'i).
 */
export class Pool {
  constructor(cap, fields = {}, make = null) {
    this.cap = cap;
    this.count = 0;                      // yaşayan sayısı
    this.age = new Float32Array(cap);    // sn
    this.life = new Float32Array(cap);   // sn; 0 = boş yuva
    for (const k in fields) this[k] = new Float32Array(cap * fields[k]);
    this.items = make ? Array.from({ length: cap }, (_, i) => make(i)) : null;
    this._next = 0;
  }

  /** Yuva numarası döner. Yaşam süresi sn; bitince update kendisi boşaltır. */
  spawn(life) {
    const i = this._next;
    this._next = i + 1 === this.cap ? 0 : i + 1;
    if (this.life[i] === 0) this.count++;
    this.age[i] = 0;
    this.life[i] = life;
    return i;
  }

  /** Yaşları ilerletir. onDead(i, pool): ölen yuva için (modül düzeyinde sabit bir işlev ver, kapanış değil). */
  update(dt, onDead) {
    if (this.count === 0) return;
    const { age, life, cap } = this;
    for (let i = 0; i < cap; i++) {
      if (life[i] === 0) continue;
      age[i] += dt;
      if (age[i] >= life[i]) {
        life[i] = 0; this.count--;
        if (onDead) onDead(i, this);
      }
    }
  }

  free(i) {
    if (this.life[i] === 0) return;
    this.life[i] = 0; this.count--;
  }

  clear() { this.life.fill(0); this.count = 0; this._next = 0; }
}

// ---- Küçük matematik ----
/** Math.hypot her çağrıda bellek ayırır; kare ve paket yollarında bu kullanılır */
export const hypot = (x, y, z = 0) => Math.sqrt(x * x + y * y + z * z);
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a, b, t) => a + (b - a) * t;
/** v'nin [a, b] içindeki yeri, 0..1 */
export const unlerp = (a, b, v) => clamp01((v - a) / (b - a));
export function smoothstep(a, b, v) { const t = unlerp(a, b, v); return t * t * (3 - 2 * t); }

/** Kare hızından bağımsız yaklaşma: a, saniyede e^-k oranında b'ye iner (k büyük = hızlı; 12 ≈ 0,2 sn'de oturur) */
export const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);
/** damp'ın açı hali: en kısa yoldan döner */
export function dampAngle(a, b, k, dt) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
  return a + d * (1 - Math.exp(-k * dt));
}

/** Yay: s = { x, v } modül düzeyinde bir kez kurulur. freq Hz, damping 1 = sarsıntısız, <1 = hafif taşma. s.x döner. */
export function spring(s, target, freq, damping, dt) {
  const w = freq * Math.PI * 2;
  // Yarı örtük adım: büyük dt'de de patlamaz
  const f = 1 + 2 * dt * damping * w, ww = w * w * dt, det = 1 / (f + dt * ww);
  const v = (s.v + ww * (target - s.x)) * det;
  s.x += v * dt;
  s.v = v;
  return s.x;
}

/** Tam sayıdan 0..1 (hep aynı sonuç) */
export function hash(n) {
  n = (n + 0x9e3779b9) | 0;
  n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d);
  n = Math.imul(n ^ (n >>> 12), 0x297a2d39);
  return ((n ^ (n >>> 15)) >>> 0) / 4294967296;
}
export const hash2 = (x, y) => hash(Math.imul(x, 374761393) + Math.imul(y, 668265263));

/** Yumuşak değer gürültüsü, -1..1 (sarsıntı, rüzgâr, alev titremesi) */
export function noise1(x, seed = 0) {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return lerp(hash(i + seed * 7919), hash(i + 1 + seed * 7919), u) * 2 - 1;
}
/** 0..1 */
export function noise2(x, y) {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return lerp(lerp(hash2(i, j), hash2(i + 1, j), u), lerp(hash2(i, j + 1), hash2(i + 1, j + 1), u), v);
}
export function fbm2(x, y, oct = 4) {
  let s = 0, a = 0.5, n = 0;
  for (let k = 0; k < oct; k++) { s += noise2(x, y) * a; n += a; a *= 0.5; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; }
  return s / n;
}

/** Tekrarlanabilir rastgele üreteç: const rnd = rng(42); rnd() -> 0..1 */
export function rng(seed) {
  let n = seed | 0;
  return () => hash(n = (n + 0x6d2b79f5) | 0);
}
