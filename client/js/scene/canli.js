// Canlı bölge. İki parça:
//   • imar: bölgenin gelişmişliğinin haritası (en çok 256², tek kanal). Her yapı çevresine yumuşak bir leke basar; değeri bölgenin
//     puanıdır (../imar.js), bölge sınırında ve kıyıda söner. Kuşbakışı zemini (zemin.js) ve komutan gözünün çimi (fp/flora.js, fp/ground.js)
//     aynı haritayı okur. Yalnız yapı değişince yenilenir ve ~4 sn'de yerine oturur; yapısı kalmayan bölge aynı yumuşaklıkla söner.
//   • Canli: kuşbakışının küçük hareketleri: baca dumanı (kademe 3+), kelebek (4+, ilkbahar ve yaz), güvercin sürüsü (5), yükselen yapının
//     tozu ve yaprakları. Hepsi baştan kurulu havuzdan, tek dokudan; eco ve min kademesinde kapalı.
import { store, TUVAL } from '../store.js';
import { iso, TH2 } from '../iso.js';
import { imarHesapla, seviye } from '../imar.js';
import { rainAt, WIND_X, WIND_Z } from '../weather.js';
import { LX, LY } from '../fp/coords.js';
import { FX_WILD, isCamp } from './base.js';

// ---------------------------------------------------------------- imar haritası

const EN_COK = 256;                       // dokunun uzun kenarı
const KENAR = 3.4;                        // m: leke bölge sınırına bu kadar kala sönmeye başlar
const BAK_MS = 120, ADIM_MS = 66;         // yapı listesi bu aralıkla yoklanır; süren geçiş bu aralıkla ilerler
const SURE = 1.9, EN_AZ = 7;              // geçiş: üstel yaklaşma (sn) + saniyede en az bu kadar basamak → tipik değişim 3-4,5 sn
const ESIK = 0.13;                        // bu puana kadar (Sv.1 kale ve bir kamp) çim bugünküdür
const M_PX = LX * 5, M_PY = LY * 5;       // 1 m'nin dünyadaki eni ve boyu (px)

const yumusak = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const kirp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rast = (a, b) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Lekenin kenarı cetvelle çizilmiş gibi durmasın: 0..1, s metrelik benek */
function benek(x, y, s) {
  const u = x / s, v = y / s, i = Math.floor(u), j = Math.floor(v), a = yumusak(u - i), b = yumusak(v - j);
  return (rast(i, j) * (1 - a) + rast(i + 1, j) * a) * (1 - b) + (rast(i, j + 1) * (1 - a) + rast(i + 1, j + 1) * a) * b;
}

/**
 * Otun rengini yeşile çeker (sRGB, 0..1). g: lekenin gücü. Yalnız doygun yeşil piksel değişir: gri kaya, kum, kar ve suya çalan renk aynı kalır.
 * Ton 95°-110°'ye yaklaşır, doygunluk en çok +%18, parlaklık en çok +%6.
 */
export const YESER = /* glsl */`
vec3 yeser(vec3 c, float g) {
  float mx = max(c.r, max(c.g, c.b)), d = mx - min(c.r, min(c.g, c.b)), s = d / max(mx, 0.04), h = (c.b - c.r) / max(d, 0.001);
  float k = g * smoothstep(0.0, 0.07, (c.g - max(c.r, c.b)) / max(mx, 0.04)) * smoothstep(0.17, 0.32, s) * (1.0 - smoothstep(0.10, 0.32, h));
  if (k < 0.004) return c;
  h = mix(h, clamp(h, -0.417, -0.167), k * 0.85);          // (b - r) / d: 95° = -0,417 · 110° = -0,167
  mx = min(mx * (1.0 + 0.06 * k), 1.0); d = mx * min(s * (1.0 + 0.18 * k), 0.94);
  return vec3(mx - d + max(-h, 0.0) * d, mx, mx - d + max(h, 0.0) * d);
}
vec3 yeserDogrusal(vec3 c, float g) { if (g < 0.01) return c; c = yeser(sqrt(max(c, 0.0)), g); return c * c; }`;

/** Yeşermenin mevsim payı: kışın yok, kırağıda çok az, sonbaharda kısık */
export const MEVSIM_YESIL = { spring: 1, summer: 1, autumn: 0.35, frost: 0.06, winter: 0 };

class Imar {
  constructor() {
    this.kita = null; this.w = this.h = 0;
    this.veri = null;                     // dokunun içeriği (0..255); satır 0 haritanın üstü
    this.surum = 0;                       // veri değişince artar: dokuyu tutan herkes kendi sayısıyla karşılaştırır
    this.kutu = [0, 0, 0, 0];             // son adımda değişen gözler: x0, y0, x1, y1 (dahil)
    this.liste = 0;                       // yapı listesi (ya da kıta) değişince artar
    this.Z = new Map();                   // bölge → { puan, kademe, ownerId }
    this.genis = this.derin = 1;          // haritanın eni ve boyu (m)
    this.imza = NaN; this.bakAn = this.adimAn = this.sonAn = -1e9; this.akiyor = false;
  }

  kademe(zoneId) { return this.Z.get(zoneId)?.kademe || 0; }

  /** (x, z) metredeki yeşerme, 0..1 */
  oku(x, z) {
    if (!this.veri) return 0;
    const i = kirp((x / this.genis * this.w) | 0, 0, this.w - 1), j = kirp((z / this.derin * this.h) | 0, 0, this.h - 1);
    return this.veri[j * this.w + i] / 255;
  }

  /** (x, z) metredeki bölge; deniz ve sınır dışı -1 */
  bolgeNo(x, z) {
    if (!this.veri || x < 0 || z < 0 || x >= this.genis || z >= this.derin) return -1;
    return this.bolge[((z / this.derin * this.h) | 0) * this.w + ((x / this.genis * this.w) | 0)] - 1;
  }

  /** Kare başına çağrılır (iki bakıştan hangisi açıksa): işi yoksa bir saat karşılaştırmasıdır */
  guncelle(structs, kita) {
    if (!kita?.zones?.length || !structs) return;
    const an = performance.now(), ara = an - this.sonAn > 1500;          // sekme arkadaydı ya da öteki bakışa geçildi: beklemeden son hâli
    this.sonAn = an;
    const yeni = kita !== this.kita;
    if (yeni) this._kur(kita);
    if (yeni || an - this.bakAn >= BAK_MS) {
      this.bakAn = an;
      let k = structs.length;
      for (let i = 0; i < structs.length; i++) { const s = structs[i]; k = (Math.imul(k, 31) + s.id * 7 + s.code * 131 + (s.level || 1) + (s.zoneId || 0) * 37 + s.gx * 1009 + s.gy * 9176) | 0; }
      if (k !== this.imza) { this.imza = k; this._hedefle(structs); this.akiyor = true; this.adimAn = an - ADIM_MS; if (yeni) this._ak(1e3); }
    }
    if (this.akiyor && an - this.adimAn >= ADIM_MS) { this._ak(ara ? 1e3 : Math.min(0.15, (an - this.adimAn) / 1000)); this.adimAn = an; }
  }

  /** Haritaya bağlı, maç boyu değişmeyenler: hangi göz hangi bölgede, sınıra yakınlık, benek */
  _kur(kita) {
    this.kita = kita;
    const gm = this.genis = kita.worldW / LX, dm = this.derin = kita.worldH / LY, k = EN_COK / Math.max(gm, dm);
    const w = this.w = Math.min(EN_COK, Math.ceil(gm * k / 4) * 4), h = this.h = Math.min(EN_COK, Math.ceil(dm * k)), n = w * h;
    this.bolge = new Uint16Array(n); this.kenar = new Float32Array(n); this.benek = new Float32Array(n);
    this.veri = new Uint8Array(n); this.simdi = new Float32Array(n); this.hedef = new Float32Array(n);
    this.guc = new Float32Array(kita.zones.length + 1);
    const { bolge, kenar } = this, ex = kita.worldW / w, ey = kita.worldH / h, kes = [];
    kita.zones.forEach((z, no) => {
      const P = z.poly;
      if (!P?.length) return;
      let y0 = Infinity, y1 = -Infinity;
      for (const p of P) { if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
      for (let j = Math.max(0, Math.floor(y0 / ey)); j <= Math.min(h - 1, Math.ceil(y1 / ey)); j++) {
        const y = (j + 0.5) * ey;
        kes.length = 0;
        for (let i = 0, o = P.length - 1; i < P.length; o = i++) if ((P[i][1] > y) !== (P[o][1] > y)) kes.push(P[i][0] + (P[o][0] - P[i][0]) * (y - P[i][1]) / (P[o][1] - P[i][1]));
        kes.sort((a, b) => a - b);
        for (let q = 0; q + 1 < kes.length; q += 2) for (let i = Math.max(0, Math.ceil(kes[q] / ex - 0.5)); i <= Math.min(w - 1, Math.floor(kes[q + 1] / ex - 0.5)); i++) bolge[j * w + i] = no + 1;
      }
    });
    // Başka bölgeye (ya da denize) uzaklık, m: iki geçişli yaklaşık dönüşüm
    const mx = gm / w, my = dm / h, mc = Math.hypot(mx, my);
    for (let j = 0, i = 0; j < h; j++) for (let x = 0; x < w; x++, i++) {
      const b = bolge[i];
      kenar[i] = !b || !x || !j || x === w - 1 || j === h - 1 || bolge[i - 1] !== b || bolge[i + 1] !== b || bolge[i - w] !== b || bolge[i + w] !== b ? 0 : 1e3;
    }
    for (let j = 1; j < h - 1; j++) for (let x = 1, i = j * w + 1; x < w - 1; x++, i++) if (kenar[i]) kenar[i] = Math.min(kenar[i], kenar[i - 1] + mx, kenar[i - w] + my, kenar[i - w - 1] + mc, kenar[i - w + 1] + mc);
    for (let j = h - 2; j > 0; j--) for (let x = w - 2, i = j * w + x; x > 0; x--, i--) if (kenar[i]) kenar[i] = Math.min(kenar[i], kenar[i + 1] + mx, kenar[i + w] + my, kenar[i + w + 1] + mc, kenar[i + w - 1] + mc);
    for (let j = 0, i = 0; j < h; j++) for (let x = 0; x < w; x++, i++) {
      const b = this.benek[i] = 0.65 * benek(x * mx, j * my, 3.1) + 0.35 * benek(x * mx + 40, j * my, 1.4);
      if (kenar[i]) kenar[i] = yumusak((kenar[i] + (b - 0.5) * 2.4) / KENAR);
    }
    this.imza = NaN; this.surum++; this.liste++;
  }

  /** Yapıların lekeleri: aynı bölgedekiler birbirine karışır (toplanıp taşmaz), başka bölgeye geçmez */
  _hedefle(structs) {
    const { w, h, bolge, kenar, hedef, guc } = this, Z = this.Z = imarHesapla(structs), ex = this.genis / w, ey = this.derin / h;
    hedef.fill(0); guc.fill(0); this.liste++;
    for (const [id, z] of Z) if (id >= 0 && id + 1 < guc.length) guc[id + 1] = 255 * kirp((z.puan - ESIK) / (1 - ESIK), 0, 1);
    for (let s = 0; s < structs.length; s++) {
      const st = structs[s], v = seviye(st), no = st.zoneId + 1;
      if (!v || !(guc[no] > 0)) continue;
      const o = isCamp(st.code) ? 0.5 : 0, cx = (st.gx - st.gy) * Math.SQRT1_2, cz = (st.gx + st.gy + 2 * o) * Math.SQRT1_2, r = 5 + v, q = 1 / (r * r);
      const x0 = Math.max(0, Math.floor((cx - r) / ex)), x1 = Math.min(w - 1, Math.ceil((cx + r) / ex)), y1 = Math.min(h - 1, Math.ceil((cz + r) / ey));
      for (let y = Math.max(0, Math.floor((cz - r) / ey)); y <= y1; y++) {
        const dz = (y + 0.5) * ey - cz;
        for (let x = x0, i = y * w + x0; x <= x1; x++, i++) {
          if (bolge[i] !== no) continue;
          const dx = (x + 0.5) * ex - cx, t = 1 - (dx * dx + dz * dz) * q * (0.85 + 0.75 * this.benek[i]);
          if (t > 0) hedef[i] += (1 - hedef[i]) * t * t * (3 - 2 * t);
        }
      }
    }
    for (let i = 0; i < hedef.length; i++) if (hedef[i]) hedef[i] *= guc[bolge[i]] * kenar[i];
  }

  _ak(dt) {
    const { simdi, hedef, veri, w } = this, k = dt > 100 ? 1 : 1 - Math.exp(-dt / SURE), e = EN_AZ * dt;
    let kalan = false, x0 = w, x1 = -1, y0 = -1, y1 = -1;
    for (let i = 0; i < simdi.length; i++) {
      const d = hedef[i] - simdi[i];
      if (d === 0) continue;
      const x = i % w;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y0 < 0) y0 = i;
      y1 = i;
      const a = d < 0 ? -d : d, s = a * k + e;
      if (s >= a) simdi[i] = hedef[i]; else { simdi[i] += d < 0 ? -s : s; kalan = true; }
      veri[i] = simdi[i] + 0.5;
    }
    this.akiyor = kalan;
    if (y0 < 0) return;
    const K = this.kutu;
    K[0] = x0; K[1] = (y0 / w) | 0; K[2] = x1; K[3] = (y1 / w) | 0; this.surum++;
  }
}

/** İki bakışın ortak haritası */
export const imar = new Imar();

// ---------------------------------------------------------------- güvercin sürüsünün yeri (iki bakışta aynı)

const YER = [[3, 4], [4, 3], [-3, 4], [4, -3], [5, 1], [1, 5], [-4, 3], [3, -4], [5, 5], [-5, 1]];
/** Kademe 5 bölgelerin sürüsü: merkezin yakınında ilk boş yer. engel(gx, gy): oraya konulmaz → [{ zone, gx, gy }] */
export function suruler(structs, engel) {
  const out = [];
  for (const [zone, z] of imar.Z) {
    if (z.kademe < 5) continue;
    let m = null;
    for (const s of structs) if (s.zoneId === zone && (s.code === 99 || s.code === 17) && (!m || s.code > m.code)) m = s;
    if (!m) continue;
    for (const [dx, dy] of YER) {
      const gx = m.gx + dx, gy = m.gy + dy;
      if (engel(gx, gy) || engel(gx + 1, gy) || engel(gx - 1, gy) || imar.bolgeNo((gx - gy) * Math.SQRT1_2, (gx + gy) * Math.SQRT1_2) !== zone) continue;
      if (structs.some((s) => { const o = isCamp(s.code) ? 0.5 : 0; return Math.hypot(s.gx + o - gx, s.gy + o - gy) < (s.code === 99 ? 2.8 : s.code < 3 ? 1.5 : 2.2); })) continue;
      out.push({ zone, gx, gy });
      break;
    }
  }
  return out;
}

// ---------------------------------------------------------------- kuşbakışının hareketleri

const DOKU = 'canli';
// Doku yerleri: x, y, en, boy (2 kat çözünürlük)
const KARE = {
  duman0: [0, 0, 64, 64], duman1: [64, 0, 64, 64], yaprak: [128, 0, 24, 24], golge: [160, 0, 48, 24], kelebek0: [128, 32, 32, 32], kelebek1: [160, 32, 32, 32], kelebek2: [192, 32, 32, 32],
  dur: [0, 64, 48, 48], gaga: [48, 64, 48, 48], uc0: [96, 64, 48, 48], uc1: [144, 64, 48, 48], uc2: [192, 64, 48, 48],
};
const KANAT = ['kelebek0', 'kelebek1', 'kelebek2', 'kelebek1'], UCUS = ['uc0', 'uc1', 'uc2', 'uc1'], RENK = [0xfff6dc, 0xf4cf5a, 0xe98a3c, 0xf3e7c4];
const BACA = 12, PUF = 6, KELEBEK = 12, SURU = 3, KUS = 7, PARCA = 28;      // havuz boyları
const Z_DUMAN = 0.2, Z_KELEBEK = 0.38, Z_KUS = 0.26;                       // bu yakınlığın altında çizilmez (1-2 piksel kalır)
const DUMAN_SN = 6.5;

function dokuYap(sahne) {
  if (sahne.textures.exists(DOKU)) return;
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d', TUVAL), T = Math.PI * 2;
  const el = (x, y, a, b, r, renk) => { g.fillStyle = renk; g.beginPath(); g.ellipse(x, y, a, b, r, 0, T); g.fill(); };
  const cok = (renk, ...p) => { g.fillStyle = renk; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); };
  // Duman: birkaç yumuşak topak
  for (let v = 0; v < 2; v++) for (let i = 0; i < 9; i++) {
    const a = i * 2.4 + v * 1.7, r = i ? 10 + 5 * rast(i, v) : 0, x = 32 + v * 64 + Math.cos(a) * r, y = 32 + Math.sin(a) * r, b = 13 + 5 * rast(v, i + 9), q = g.createRadialGradient(x, y, 0, x, y, b), t = 224 + 28 * rast(i, v + 5) | 0;
    q.addColorStop(0, `rgba(${t},${t},${t},.8)`); q.addColorStop(0.5, `rgba(${t},${t},${t},.46)`); q.addColorStop(1, `rgba(${t},${t},${t},0)`);
    g.fillStyle = q; g.fillRect(v * 64, 0, 64, 64);
  }
  el(140, 12, 10, 4.6, -0.5, '#fff'); g.strokeStyle = 'rgba(90,90,70,.55)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(132, 16.5); g.lineTo(148.5, 7.5); g.stroke();
  { const q = g.createRadialGradient(0, 0, 0, 0, 0, 22); q.addColorStop(0, 'rgba(10,14,8,.9)'); q.addColorStop(1, 'rgba(10,14,8,0)'); g.save(); g.translate(184, 12); g.scale(1, 0.48); g.fillStyle = q; g.fillRect(-24, -24, 48, 48); g.restore(); }
  // Kelebek: açık, yarım, kapalı kanat (renk çizerken verilir)
  [1, 0.6, 0.2].forEach((k, i) => {
    const x = 144 + i * 32, y = 49;
    for (const s of [-1, 1]) {
      el(x + s * 6.6 * k, y - 4, 6.8 * k + 0.6, 6.4, s * 0.5, '#fff'); el(x + s * 5 * k, y + 5, 5 * k + 0.5, 5, -s * 0.4, '#e9e4d8');
      el(x + s * 10.4 * k, y - 6.5, 1.9 * k + 0.3, 2.6, s * 0.5, 'rgba(60,45,35,.75)');
    }
    el(x, y, 1.3, 7, 0, '#3a2f28');
  });
  // Güvercin, sağa bakar: gövde, boyun parıltısı, iki koyu kanat çizgisi
  const govde = (x, y, egim) => { g.save(); g.translate(x, y); g.rotate(egim); cok('#5d666f', -9, -2.5, -21, -1.5, -21, 3.5, -8, 4); el(0, 0, 11.5, 6.4, 0, '#8e98a2'); el(3, 2.4, 8, 3.8, 0, '#a3acb4'); g.restore(); };
  const bas = (x, y) => { el(x - 2.4, y + 4.2, 3.9, 4.8, 0.5, '#5f7a70'); el(x, y, 3.9, 3.6, 0, '#6b7680'); cok('#c9b79a', x + 3.2, y - 0.8, x + 7, y + 0.9, x + 3, y + 1.6); el(x + 1.2, y - 0.6, 0.9, 0.9, 0, '#d8672c'); };
  const kanat = (x) => { el(x - 3, 92, 9.5, 4.6, 0.12, '#79838d'); g.strokeStyle = '#3c444c'; g.lineWidth = 1.8; for (const o of [-9, -5]) { g.beginPath(); g.moveTo(x + o, 89.5); g.lineTo(x + o + 1.6, 95.5); g.stroke(); } };
  const bacak = (x) => { g.strokeStyle = '#b5544a'; g.lineWidth = 1.5; for (const o of [-1.5, 2.5]) { g.beginPath(); g.moveTo(x + o, 98); g.lineTo(x + o + 0.8, 104); g.stroke(); } };
  bacak(23); govde(22, 93, -0.16); kanat(23); bas(33, 83);
  bacak(71); govde(70, 94, 0.20); kanat(71); bas(83, 98);
  [[-15, -11], [-3.5, -13], [11, -10]].forEach(([dy, ucx], i) => {
    const x = 120 + i * 48, y = 88;
    cok('#6a747e', x - 5, y - 1, x + 7, y - 1, x + ucx + 9, y + dy * 0.85 - 2, x + ucx - 3, y + dy * 0.9);       // arka kanat
    govde(x, y, 0); bas(x + 12.5, y - 2.4);
    cok('#7f8a94', x - 6, y, x + 7, y, x + ucx + 7, y + dy, x + ucx - 6, y + dy * 1.06);
    cok('#3f474f', x + ucx + 7, y + dy, x + ucx - 6, y + dy * 1.06, x + ucx - 3.4, y + dy * 0.82, x + ucx + 7, y + dy * 0.78);
  });
  const doku = sahne.textures.addCanvas(DOKU, c);
  for (const k in KARE) doku.add(k, 0, ...KARE[k]);
}

export class Canli {
  constructor(sahne) {
    this.s = sahne; this.kapali = true; this.liste = -1; this.secAn = this.bakAn = this.kelAn = -1e9; this.bacalar = []; this.acik = [];
    dokuYap(sahne);
    const res = (kare, olcek = 0.5) => { const o = sahne.add.image(0, 0, DOKU, kare).setScale(olcek).setVisible(false); sahne._applyFx(o, null, FX_WILD); return o; };
    this.puf = Array.from({ length: BACA * PUF }, (_, i) => res(`duman${i & 1}`));
    this.kelebek = Array.from({ length: KELEBEK }, (_, i) => ({ o: this._boya(res('kelebek0', 0.44 + 0.1 * rast(i, 3)), RENK[i % 4]), x: 0, y: 0, d: 0, faz: rast(i, 1) * 50, var: 0, son: -1, kare: -1 }));
    this.suru = Array.from({ length: SURU }, (_, n) => ({
      zone: -1, x: 0, y: 0, hava: 1, var: 0, ucAn: -1e9, urkAn: -1e9, savasAn: -1e9, gor: false,
      kus: Array.from({ length: KUS }, (_, i) => ({ o: res('dur', 0.6), g: res('golge', 0.5), gx: (rast(i, n + 7) - 0.5) * 190, gy: (rast(n + 3, i) - 0.5) * 110, hx: 0, hy: 0, faz: rast(i * 5, n) * 20, yon: 1, yurAn: 0, ad: 'dur' })),
    }));
    for (const f of this.suru) for (const k of f.kus) { k.hx = k.gx; k.hy = k.gy; this._boya(k.g, 0xffffff); }
    this.parca = Array.from({ length: PARCA }, () => ({ o: res('yaprak'), t: 1, dur: 1, x: 0, y: 0, vx: 0, vy: 0, h: 0, vh: 0, don: 0, duman: false, b: 0.5 }));
    this.parcaVar = 0; this.sira = 0;
  }

  _boya(o, renk) { o.setTint(renk); o.tintFill = FX_WILD; return o; }

  /** Kare başına (scene.js update) */
  adim(time, dt) {
    const s = this.s;
    if (this.parcaVar) this._parcalar(dt);
    const tier = s.power?.tier, kapali = tier === 'eco' || tier === 'min' || !store.continent;
    if (kapali) { if (!this.kapali) this._gizle(); this.kapali = true; return; }
    this.kapali = false;
    if (this.liste !== imar.liste) { this.liste = imar.liste; this._yapilar(); }
    const cam = s.cameras.main, z = cam.zoom, v = cam.worldView;
    if (time - this.secAn > 240) { this.secAn = time; this._bacaSec(z, v); }
    this._duman(time, dt);
    const mev = store.season || 'spring', p = Number(store.seasonProgress) || 0, sakin = (s.dayNight?.night || 0) < 0.3 && rainAt(mev, p) < 0.06 && !(s._winterFactorVisual > 0.02);          // kış payı üstel söner, tam sıfıra inmez
    this._kelebekler(time, dt, z, v, sakin && (mev === 'spring' || mev === 'summer'), tier);
    this._kuslar(time, dt, z, v, sakin && mev !== 'winter' && mev !== 'frost');
  }

  _gizle() {
    for (const o of this.puf) o.setVisible(false);
    for (const k of this.kelebek) { k.var = 0; k.son = -1; k.o.setVisible(false); }
    for (const f of this.suru) this._suruGizle(f, 0);
  }

  _suruGizle(f, vari) { f.var = vari; f.gor = false; for (const k of f.kus) { if (k.o.visible) k.o.setVisible(false); if (k.g.visible) k.g.setVisible(false); } }

  /** Yapı listesi değişti: tüten bacalar ve sürülerin yeri */
  _yapilar() {
    const eski = new Map(this.bacalar.map((b) => [b.id, b.guc])), S = store.structures || [];
    this.bacalar = [];
    for (const st of S) {
      if (st.code < 11 || imar.kademe(st.zoneId) < 3) continue;
      const b = this.s._yapiOlcu(st.code, st.level).baca;
      if (!b) continue;
      const o = isCamp(st.code) ? 0.5 : 0, p = iso(st.gx + o, st.gy + o);
      this.bacalar.push({ id: st.id, st, x: p.x + b[0], y: p.y + b[1], d: 1000 + (st.gx + st.gy + 2 * o) * 10 + 5.5, faz: rast(st.id, 11), guc: eski.get(st.id) || 0 });
    }
    this.acik.length = 0; this.secAn = -1e9;
    const L = suruler(S, (gx, gy) => { const p = iso(gx, gy); return this.s._isTerrainBlocked(p.x, p.y); });
    for (const f of this.suru) if (!L.some((q) => q.zone === f.zone)) { this._suruGizle(f, 0); f.zone = -1; }
    this.yerler = L.map((q) => { const p = iso(q.gx, q.gy); return { zone: q.zone, x: p.x, y: p.y }; });
    for (const f of this.suru) { const q = this.yerler.find((e) => e.zone === f.zone); if (q && (q.x !== f.x || q.y !== f.y)) { f.x = q.x; f.y = q.y; f.ucAn = this.s.time.now; } }          // yerine yapı kuruldu: sürü havalanıp yenisine konar
  }

  _bacaSec(z, v) {
    const L = this.acik, zo = store.zoneOwners || [];
    L.length = 0;
    if (z < Z_DUMAN) return;
    for (let i = 0; i < this.bacalar.length && L.length < BACA; i++) {
      const b = this.bacalar[i], st = b.st;
      if (b.x < v.x - 80 || b.x > v.right + 40 || b.y < v.y - 40 || b.y > v.bottom + 170) continue;
      if ((st.code !== 99 && zo.length && zo[st.zoneId] !== st.ownerId) || st.hp < st.maxHp * 0.34) continue;          // sahipsiz yapının ocağı sönüktür; yanan yapının kendi dumanı var
      L.push(b);
    }
  }

  /** Bacadan yükselip rüzgârla dağılan ince duman: yeri yalnız saate bağlıdır, saklanan durum yok */
  _duman(time, dt) {
    const L = this.acik, sis = 1 - 0.45 * (this.s.dayNight?.night || 0);
    for (let i = 0, n = 0; i < BACA; i++) {
      const b = i < L.length ? L[i] : null;
      if (b && b.guc < 1) b.guc = Math.min(1, b.guc + dt * 0.35);
      for (let j = 0; j < PUF; j++, n++) {
        const o = this.puf[n];
        if (!b) { if (o.visible) o.setVisible(false); continue; }
        const q = time * 0.001 / DUMAN_SN + j / PUF + b.faz, t = q - Math.floor(q), f = b.faz * 40 + j * 2.1;
        o.x = b.x + WIND_X * (14 * t + 74 * t * t) + Math.sin(t * 5 + f) * 5 * t;
        o.y = b.y - 2 - 132 * t * (1 - 0.28 * t) + Math.cos(t * 4 + f) * 3 * t;
        o.setScale(0.27 + 1.05 * t).setAlpha(0.8 * b.guc * sis * Math.min(1, t * 18) * (1 - t * t) * (1 - 0.45 * t));
        if (o._depth !== b.d) o.setDepth(b.d);
        if (!o.visible) o.setVisible(true);
      }
    }
  }

  _kelebekler(time, dt, z, v, acik, tier) {
    const n = acik && z >= Z_KELEBEK ? (tier === 'high' ? KELEBEK : 7) : 0;
    if (time - this.kelAn > 700) { this.kelAn = time; if (n) this._cicekSec(n, time, v); }
    for (let i = 0; i < KELEBEK; i++) {
      const k = this.kelebek[i];
      const ister = i < n && time < k.son && k.x > v.x - 60 && k.x < v.right + 60 && k.y > v.y - 60 && k.y < v.bottom + 60;
      k.var = kirp(k.var + (ister ? dt : -dt) * 1.4, 0, 1);
      if (k.var <= 0) { if (k.o.visible) k.o.setVisible(false); continue; }
      const t = time * 0.001 + k.faz, o = k.o, once = o.x;
      o.x = k.x + Math.sin(t * 0.62) * 46 + Math.sin(t * 1.9 + k.faz) * 15;
      o.y = k.y - 25 + Math.cos(t * 0.51 + k.faz) * 21 + Math.sin(t * 2.7) * 8 - 3 * Math.abs(Math.sin(t * 7));
      const kon = Math.sin(t * 0.23 + k.faz) > 0.82, kare = kon ? (t * 1.6 & 1) + 1 : (t * 15 | 0) & 3;          // arada süzülüp kanadını ağır ağır açıp kapar
      if (kare !== k.kare) { k.kare = kare; o.setFrame(KANAT[kare], false, false); }
      if (Math.abs(o.x - once) > 0.05) o.setFlipX(o.x < once);
      o.setAlpha(k.var);
      if (!o.visible) o.setVisible(true);
    }
  }

  /** Boşta kalan kelebeğe ekrandaki bir çiçek ya da çalı seçilir; dövüşülen yere gitmez */
  _cicekSec(n, time, v) {
    const C = this.s._cevre;
    for (const k of this.kelebek) if (k.var > 0 && this._yakin(k.x, k.y, 11, true)) k.son = 0;          // yanında dövüş başladı
    if (!C?.size) return;
    for (let i = 0; i < n; i++) {
      const k = this.kelebek[i];
      if (k.var > 0 || time < k.son) continue;
      let say = 0, sec = null;
      for (const o of C.values()) {
        if ((!o.visible && !o._pisik) || o._sus || o.x < v.x || o.x > v.right || o.y < v.y || o.y > v.bottom) continue;
        const ad = o.frame.name;
        if (!/^(p_(cicek|gul|cali|asma|fidan)|y_ot)/.test(ad) || imar.oku(o.x / M_PX, o.y / M_PY) < 0.42) continue;
        if (Math.random() * ++say < 1) sec = o;
      }
      if (!sec) return;
      if (this._yakin(sec.x, sec.y, 11, true)) continue;
      k.x = sec.x; k.y = sec.y; k.son = time + 9000 + Math.random() * 9000; k.faz = Math.random() * 60;
      k.o.setDepth(1000 + (sec.y / TH2) * 10 + 14);
    }
  }

  /** (x, y) çevresinde r metre içinde yürüyen ya da dövüşen asker var mı */
  _yakin(x, y, r, savas) {
    const rx = r * M_PX, ry = r * M_PY;
    for (const u of this.s.unitSprites.values()) {
      const dx = (u.curX - x) / rx, dy = (u.curY - y) / ry;
      if (dx * dx + dy * dy > 1 || u.hp <= 0) continue;
      if (u.state === 'attack' || u.state === 'hurt' || (!savas && Math.abs(u.targetX - u.curX) + Math.abs(u.targetY - u.curY) > 2.5)) return true;
    }
    return false;
  }

  _kuslar(time, dt, z, v, acik) {
    const Y = this.yerler || [], yakin = z >= Z_KUS;
    if (yakin && time - this.bakAn > 180) {
      this.bakAn = time;
      for (const q of Y) {          // ekrana giren yer boştaki sürüye verilir
        if (q.x < v.x - 200 || q.x > v.right + 200 || q.y < v.y - 160 || q.y > v.bottom + 260 || this.suru.some((f) => f.zone === q.zone)) continue;
        const f = this.suru.find((e) => e.zone < 0 || !e.gor);
        if (f) { f.zone = q.zone; f.x = q.x; f.y = q.y; f.hava = 0; f.var = 0; f.ucAn = f.urkAn = f.savasAn = -1e9; }
      }
      for (const f of this.suru) if (f.gor) { if (this._yakin(f.x, f.y, 14, true)) f.savasAn = f.urkAn = time; else if (this._yakin(f.x, f.y, 3.6, false)) f.urkAn = time; }
    }
    const iyi = acik;
    for (const f of this.suru) {
      if (f.zone < 0) continue;
      acik = iyi && time - f.savasAn > 9000;          // savaşta sürü uzaklaşır, ortalık durulunca döner
      f.gor = yakin && f.x > v.x - 260 && f.x < v.right + 260 && f.y > v.y - 220 && f.y < v.bottom + 420;
      if (!f.gor || (!acik && f.var <= 0)) { if (f.var || f.kus[0].o.visible) this._suruGizle(f, 0); f.gor = f.gor && yakin; continue; }
      const ucar = !acik || time - f.urkAn < 5500 || time - f.ucAn < 5000;
      f.hava = kirp(f.hava + (ucar ? dt / 1.1 : -dt / 2.4), 0, 1);
      f.var = kirp(f.var + (acik ? dt * 0.8 : f.hava > 0.8 ? -dt * 0.45 : 0), 0, 1);          // hava bozdu ya da gece oldu: havalanır, uzaklaşırken kaybolur
      for (let i = 0; i < KUS; i++) this._kus(f, f.kus[i], i, time, dt);
    }
  }

  _kus(f, k, i, time, dt) {
    const e = yumusak(kirp(f.hava * 1.35 - i * 0.05, 0, 1)), t = time * 0.001;
    if (e === 0) {          // yerde: birkaç adım atar, yem gagalar
      if (time > k.yurAn) { k.yurAn = time + 1800 + Math.random() * 5200; if (Math.random() < 0.6) { k.hx = (Math.random() - 0.5) * 210; k.hy = (Math.random() - 0.5) * 120; } }
      const dx = k.hx - k.gx, dy = k.hy - k.gy, d = Math.sqrt(dx * dx + dy * dy);
      if (d > 1.5) { const a = Math.min(1, 24 * dt / d); k.gx += dx * a; k.gy += dy * a; if (Math.abs(dx) > 1) k.yon = dx < 0 ? -1 : 1; }
      this._kare(k, d <= 1.5 && Math.sin(t * 5.2 + k.faz) > 0.35 && Math.sin(t * 0.7 + k.faz * 3) > -0.2 ? 'gaga' : 'dur');
    }
    const a = t * (0.85 + 0.06 * i) + k.faz, r = 3.1 + 0.45 * (i % 3), yx = f.x + k.gx, yy = f.y + k.gy;
    const x = yx + (f.x + Math.cos(a) * r * M_PX - yx) * e, y = yy + (f.y + Math.sin(a) * r * M_PY * 0.8 - yy) * e, h = e * (3.3 + 0.7 * Math.sin(a * 0.7 + i)) * M_PY;
    if (e > 0) {
      const dx = x - k.o.x;
      if (Math.abs(dx) > 0.2) k.yon = dx < 0 ? -1 : 1;
      this._kare(k, Math.sin(t * 0.9 + i) > 0.55 && e === 1 ? 'uc1' : UCUS[(t * 17 + i * 1.3 | 0) & 3]);          // kanat çırpar, arada süzülür
    }
    const o = k.o, der = 1000 + (y / TH2) * 10 + 1 + e * 60, adim = e === 0 ? Math.abs(Math.sin(t * 9 + k.faz)) * (Math.abs(k.hx - k.gx) > 2 ? 0.8 : 0) : 0;
    o.x = x; o.y = y - 6 - h - adim;
    if (o.flipX !== k.yon < 0) o.setFlipX(k.yon < 0);
    o.setAlpha(f.var); if (Math.abs(o._depth - der) > 0.5) o.setDepth(der);
    k.g.x = x; k.g.y = y; k.g.setAlpha(f.var * (0.42 - 0.26 * e));
    if (!o.visible) { o.setVisible(true); k.g.setVisible(true).setDepth(9.5); }
  }

  _kare(k, ad) { if (k.ad !== ad) { k.ad = ad; k.o.setFrame(ad, false, false); } }

  /** Yapı yükseldi: dibinden hafif toz kalkar, birkaç yaprak savrulur. buyuk: kale */
  yuksel(x, y, derin, buyuk) {
    if (this.s.power?.tier === 'min') return;
    const kis = store.season === 'winter', guz = store.season === 'autumn', R = buyuk ? 1.6 : 1, n = this.s.power?.tier === 'eco' ? 5 : 13;
    for (let i = 0; i < n; i++) {
      const q = this.parca[this.sira = (this.sira + 1) % PARCA], toz = i < n * 0.55, a = (i / n) * Math.PI * 2 * 2 + Math.random();
      if (q.t >= q.dur) this.parcaVar++;
      q.duman = toz; q.t = 0; q.dur = toz ? 1.1 + Math.random() * 0.5 : 1.5 + Math.random() * 0.9; q.b = toz ? 0.32 * R : 0.42 + Math.random() * 0.16;
      q.x = x + Math.cos(a) * 34 * R; q.y = y + Math.sin(a) * 22 * R; q.vx = Math.cos(a) * (toz ? 34 : 26) * R + WIND_X * 16; q.vy = Math.sin(a) * (toz ? 20 : 14) * R + WIND_Z * 8;
      q.h = toz ? 2 : 10; q.vh = toz ? 12 : 78 + Math.random() * 46; q.don = (Math.random() - 0.5) * 9;
      q.o.setFrame(toz ? `duman${i & 1}` : 'yaprak', false, false).setDepth(derin + 3).setRotation(0).setVisible(true).setAlpha(0);
      this._boya(q.o, toz ? (kis ? 0xe8eef4 : 0xcdbb98) : kis ? 0xb9a27c : guz ? 0xcf8a35 : i & 1 ? 0x7fa04a : 0xa3b356);
    }
  }

  _parcalar(dt) {
    for (const q of this.parca) {
      if (q.t >= q.dur) continue;
      q.t += dt;
      const o = q.o, t = Math.min(1, q.t / q.dur);
      if (t >= 1) { o.setVisible(false); this.parcaVar--; continue; }
      const s = Math.exp(-2.1 * dt);
      q.vx *= s; q.vy *= s; q.x += q.vx * dt; q.y += q.vy * dt; q.vh -= (q.duman ? 4 : 96) * dt; q.h = Math.max(0, q.h + q.vh * dt);
      o.x = q.x + (q.duman ? 0 : Math.sin(q.t * 5 + q.don) * 7); o.y = q.y - q.h;
      if (q.duman) o.setScale(q.b * (0.7 + 1.5 * t)).setAlpha(0.5 * Math.min(1, t * 8) * (1 - t));
      else { if (q.h > 0) o.setRotation(o.rotation + q.don * dt); o.setScale(q.b).setAlpha(Math.min(1, (1 - t) * 3)); }
    }
  }
}
