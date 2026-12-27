// Yerleşimin çevresi: binaların arası boş durmasın. Hangi karede ne duracağı burada seçilir; kuşbakışı (scene/structures.js)
// ve komutan gözü aynı listeyi çizer. Yalnız görüntüdür: çarpışması yok, sunucu bilmez. Aynı yapılar her oyuncuda aynı listeyi verir.

const kale = (c) => c === 99, kamp = (c) => c >= 11 && c <= 17, kule = (c) => c >= 3 && c <= 6;
/** Tam sayılardan 0..1 arası sabit rastlantı */
export function serp(a, b, c = 0) {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483629);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Yapının işine göre eşya: ilk sıradakiler önce konur
const ESYA = {
  99: ['p_kuyu', 'p_araba', 'p_saman', 'p_silah', 'p_fici', 'p_odun', 'p_cali', 'p_sandik', 'p_cicek'],
  11: ['p_silah', 'p_saman', 'p_citx', 'p_merdiven', 'p_city', 'p_cali'], 12: ['p_siper', 'p_ok', 'p_silah', 'p_odun', 'p_cicek'], 13: ['p_tas', 'p_araba', 'p_kaya', 'p_kutuk'],
  14: ['p_cuval', 'p_ates', 'p_fici', 'p_saman'], 15: ['p_kaya', 'p_cali', 'p_ates'], 16: ['p_kereste', 'p_kutuk', 'p_odun', 'p_araba'], 17: ['p_siper', 'p_merdiven', 'p_ates', 'p_silah', 'p_cali'],
  3: ['p_ok', 'p_cali', 'p_fici'], 4: ['p_odun', 'p_fici', 'p_kaya'], 5: ['p_silah', 'p_sandik', 'p_cali'], 6: ['p_tas', 'p_merdiven', 'p_kaya', 'p_kereste'],
  1: ['p_kereste', 'p_kutuk', 'p_cicek', 'p_cali'], 2: ['p_tas', 'p_cali', 'p_kaya', 'p_cicek'],
};
const ADET = { 99: 8, 1: 0, 2: 0 };
const YESIL = ['p_cali', 'p_cicek', 'y_ot', 'y_ot2', 'p_cali', 'y_ot'];      // boş kalan kenarlara
const YAMA = ['y_a', 'y_b', 'y_c'];
const KURT = [['k_les', 2.8, 4.2], ['k_kemik', 2.6, 4.0], ['k_kazik', 2.8, 4.6], ['k_agac', 2.8, 4.4], ['k_kaya', 2.7, 4.5], ['k_kaya2', 2.8, 5.0],
  ['k_agac', 4.5, 7.5], ['k_kemik', 4.6, 7.0], ['k_kaya', 5.0, 8.5], ['k_agac', 5.5, 9.0], ['k_les', 5.5, 8.0], ['k_kaya2', 5.0, 9.0], ['k_kemik', 6.0, 9.5], ['y_ot2', 3.0, 6.0]];
const YOL_EN_UZUN = 11;      // hücre: bundan uzak iki yapı patikayla bağlanmaz

// Bölgenin süsü: [ad, çeşit sayısı, bölge merkezinden kayma (gx, gy), yarıçap (m)]. Aynı sayılar art/world/continent.py'dedir (YER['ozel'])
const SUS = { rune: [['rune', 2, 0, 0, 2.6]], goblin: [['goblin', 2, 0, 0, 2.6]], mine: [['damar', 3, 3.2, -3.2, 2.0]], fertile: [['kuyu', 1, 3.6, -2.4, 0.5], ['degirmen', 1, -0.08, -4.04, 1.0]] };

/**
 * Dikilitaş halkası, altın damarı, çapulcu ocağı, kuyu, yel değirmeni: haritaya çizili değildir, üstüne yapı kurulunca kalkar.
 * @param zones kıtanın bölgeleri (sırası önemlidir: çeşit sırayla döner); hucre (bölge) → [gx, gy] merkezi
 * @returns [{ ad: 'rune_0', gx, gy, r }]
 */
export function susler(zones, hucre) {
  const say = {}, out = [];
  for (const z of zones || []) for (const [ad, n, dx, dy, r] of SUS[z.biome] || []) {
    if (ad === 'degirmen' && z.isSpawn) continue;
    const i = say[ad] = (say[ad] ?? -1) + 1, [gx, gy] = hucre(z);
    out.push({ ad: `${ad}_${i % n}`, gx: gx + dx, gy: gy + dy, r });
  }
  return out;
}

/** İki nokta en çok r uzakta mı (Math.hypot ile aynı sonuç; uzaktakiler hesaplanmadan elenir) */
const yakin = (dx, dy, r) => dx < r && dx > -r && dy < r && dy > -r && Math.hypot(dx, dy) < r;
/** Hücrenin sayı anahtarı (harita ±2048 hücreden küçüktür) */
const ak = (x, y) => (x + 2048) * 4096 + y + 2048;

/**
 * @param structs [{ id, code, gx, gy, ownerId }]
 * @param engel (gx, gy) → dağ, su gibi yapı konamayan yer mi
 * @param inler [{ id, gx, gy, olu }] kurt inleri (ondalıklı hücre); bolge (gx, gy) → bölge no
 * @param sus susler() listesi; bitki (gx, gy) → haritada ağaç ya da kaya var mı (bitki.js)
 * @param bellek Map: haritaya bağlı cevaplar (inlerin çevresi) çağrılar arasında burada kalır; harita, engel ya da bitki değişince yenisi verilir
 * @returns [{ ad, gx, gy, f, ownerId, sus }]  ad: 'y_…' zemin yaması, 'p_…' eşya, sus: true ise bölge süsü; f: aynalı
 */
export function yerlesim(structs, engel, inler, bolge, sus, bitki, bellek) {
  const is = yerlesimAdim(structs, engel, inler, bolge, sus, bitki, bellek);
  for (;;) { const r = is.next(); if (r.done) return r.value; }
}

/** Aynı iş, küçük adımlarla: her "yield"de durup sonraki karede sürdürülebilir (adım ≈ 0,02 ms). Bitene dek structs ve sus değişmemelidir */
export function* yerlesimAdim(structs, engel, inler = [], bolge = null, sus = [], bitki = null, bellek = null) {
  const dolu = new Set(), out = [];
  const orta = new Map();
  for (const s of structs) {
    if (kale(s.code)) for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) dolu.add(ak(s.gx + x, s.gy + y));
    else if (kamp(s.code)) for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) dolu.add(ak(s.gx + x, s.gy + y));
    else dolu.add(ak(s.gx, s.gy));
    if (s.code > 2) { const L = orta.get(s.ownerId); const o = { x: s.gx + (kamp(s.code) ? 0.5 : 0), y: s.gy + (kamp(s.code) ? 0.5 : kale(s.code) ? 2 : 0), k: kale(s.code) }; if (L) L.push(o); else orta.set(s.ownerId, [o]); }
  }
  yield;
  const acik = [];
  for (const u of sus) if (!ustunde(u)) acik.push(u);
  for (const u of acik) out.push({ ad: u.ad, gx: u.gx, gy: u.gy, f: false, sus: true });
  /** Eşya konmaz: süsün, haritadaki ağacın ya da kayanın üstü */
  const kapali = (x, y) => (bitki?.(x, y) ?? false) || susta(x, y);
  yield;
  const esya = new Set();
  const koy = (ad, x, y, t, ownerId) => {
    const k = ak(x, y);
    if (dolu.has(k) || esya.has(k) || engel(x, y) || kapali(x, y)) return false;
    esya.add(k);
    out.push({ ad, gx: x + (serp(x, y, t) - 0.5) * 0.24, gy: y + (serp(y, x, t + 1) - 0.5) * 0.24, f: false, ownerId });
    return true;
  };
  for (const s of [...structs].sort((a, b) => (b.code > 2) - (a.code > 2) || a.gx - b.gx || a.gy - b.gy)) {
    yield;
    const L = ESYA[s.code];
    if (s.code <= 2) {        // sur: her karede toprak, arada bir eşya
      const r = serp(s.gx, s.gy, 3);
      out.push({ ad: YAMA[(r * 3) | 0], gx: s.gx, gy: s.gy, f: serp(s.gx, s.gy, 4) < 0.5 });
      if (L && serp(s.gx, s.gy, 5) < 0.15) {
        const y = [[1, 0], [0, 1], [-1, 0], [0, -1]][(serp(s.gx, s.gy, 6) * 4) | 0];
        koy(L[(serp(s.gx, s.gy, 7) * L.length) | 0], s.gx + y[0], s.gy + y[1], 8, s.ownerId);
      }
      continue;
    }
    if (!L) continue;
    // çevre halkası; kapının önü (kalede +gy) açık kalır
    const a0 = kale(s.code) ? -2 : -1, a1 = kale(s.code) ? 2 : kamp(s.code) ? 2 : 1, halka = [];
    for (let x = a0; x <= a1; x++) for (let y = a0; y <= a1; y++) if ((x === a0 || x === a1 || y === a0 || y === a1) && !(kale(s.code) && y === a1 && Math.abs(x) < 2)) halka.push([x, y, serp(s.gx + x, s.gy + y, s.code)]);
    halka.sort((p, q) => p[2] - q[2]);
    let n = ADET[s.code] ?? (kamp(s.code) ? 3 : 2), i = 0;
    for (const [x, y, r] of halka) {
      if (n > 0) { if (koy(L[i % L.length], s.gx + x, s.gy + y, i, s.ownerId)) { i++; n--; } }
      else if (r > 0.55) koy(YESIL[(r * 6131 | 0) % YESIL.length], s.gx + x, s.gy + y, 5);
    }
    if (kale(s.code)) for (let y = 2; y <= 3; y++) {      // kapıdan inen taş yol
      if (engel(s.gx, s.gy + y) || dolu.has(ak(s.gx, s.gy + y))) break;
      out.push({ ad: y === 2 ? 'y_tas' : 'y_tas2', gx: s.gx, gy: s.gy + y - 0.1, f: false });
    }
    else if (!kamp(s.code)) out.push({ ad: 'y_d', gx: s.gx, gy: s.gy, f: false });        // kampın meydanı kendi resmindedir (kamp_yer)
  }
  // patikalar: her sahibin yapıları kaleden başlayarak en yakınına bağlanır
  for (const L of orta.values()) {
    const bekle = L.slice().sort((a, b) => b.k - a.k || a.x - b.x || a.y - b.y);
    if (bekle.length < 2) continue;
    // en yakın bağlı yapı her bekleyenin üstünde durur (d, b): yeni bağlananla bir kez karşılaştırılır
    let son = bekle.shift();
    const uzak = bekle.map((o) => ({ o, d: Infinity, b: son }));
    while (uzak.length) {
      yield;
      let bi = 0;
      for (let i = 0; i < uzak.length; i++) {
        const u = uzak[i], d = Math.hypot(son.x - u.o.x, son.y - u.o.y);
        if (d < u.d) { u.d = d; u.b = son; }
        if (u.d < uzak[bi].d) bi = i;
      }
      const u = uzak.splice(bi, 1)[0]; son = u.o;
      if (u.d <= YOL_EN_UZUN && u.d > 1.5) yol(u.b, son, u.d);
    }
  }
  for (const n of inler) { yield; kurtlar(n, cevresi(n)); }
  return out;

  /** Süsün üstüne yapı kurulmuş mu: yalnız çevresindeki hücrelere bakılır */
  function ustunde(u) {
    const r = u.r + 0.5, x1 = Math.ceil(u.gx + r), y1 = Math.ceil(u.gy + r);
    for (let x = Math.floor(u.gx - r); x <= x1; x++) for (let y = Math.floor(u.gy - r); y <= y1; y++) if (dolu.has(ak(x, y)) && Math.hypot(x - u.gx, y - u.gy) < r) return true;
    return false;
  }
  function susta(x, y) {
    for (let i = 0; i < acik.length; i++) { const u = acik[i]; if (yakin(x - u.gx, y - u.gy, u.r + 0.3)) return true; }
    return false;
  }

  /** Kurt bölgesinin yapılara bağlı olmayan yanı: engelsiz ve bölge içindeki yerler. { yol: [öğe], aday: [[öğe…] her eşya için sırayla denenecek yerler] } */
  function cevresi(n) {
    const ad = `${n.id}:${n.gx}:${n.gy}`, eski = bellek?.get(ad);
    if (eski) return eski;
    const uy = (x, y) => !engel(x, y) && (!bolge || bolge(x, y) === n.id), yol = [];
    const K = (ad, x, y, f = false) => { if (uy(x, y)) yol.push({ ad, gx: x, gy: y, f }); };
    const s = (i) => serp(n.id * 31 + 7, i, 17);
    // ağız ekranda aşağı (+gx, +gy) bakar
    for (let i = 0; i < 5; i++) { const t = 1.5 + i * 0.62; K(i & 1 ? 'y_kurt2' : 'y_kurt', n.gx + t + (s(i) - 0.5) * 0.4, n.gy + t * 0.72, s(i + 9) < 0.5); }
    for (let i = 0; i < 3; i++) K(i & 1 ? 'y_kurt' : 'y_kurt2', n.gx + 0.9 - i * 0.55, n.gy + 1.9 + i * 0.6, i === 1);
    K('y_iz', n.gx + 5.0, n.gy + 3.4, true); K('y_iz', n.gx + 6.0, n.gy + 3.5, true); K('y_iz', n.gx - 0.6, n.gy + 4.1); K('y_iz', n.gx - 0.7, n.gy + 5.1);
    const aday = KURT.map(([ad, r0, r1], i) => {
      const L = [];
      for (let k = 0; k < 6; k++) {
        const a = s(i * 13 + k * 5) * Math.PI * 2, r = r0 + (r1 - r0) * s(i * 7 + k * 3 + 100), x = n.gx + Math.cos(a) * r, y = n.gy + Math.sin(a) * r;
        if (uy(x, y) && !bitki?.(x, y)) L.push({ ad, gx: x, gy: y, f: s(i + 200 + k) < 0.5 });
      }
      return L;
    }), yeni = { yol, aday };
    bellek?.set(ad, yeni);
    return yeni;
  }

  /** Kurt bölgesi: ağızdan çıkan çiğnenmiş yollar, çevrede leş, kemik, kuru ağaç ve kaya */
  function kurtlar(n, { yol, aday }) {
    const bos = (e) => !dolu.has(ak(Math.round(e.gx), Math.round(e.gy))), yer = [];
    for (const e of yol) if (bos(e)) out.push(e);
    for (const L of aday) for (const e of L) {
      if (!bos(e) || susta(e.gx, e.gy) || yer.some((q) => Math.hypot(q.gx - e.gx, q.gy - e.gy) < 1.5)) continue;
      yer.push(e); out.push(e);
      break;
    }
  }

  function yol(a, b, d) {
    const n = Math.max(2, Math.round(d / 0.72)), dx = (b.x - a.x) / d, dy = (b.y - a.y) / d, eg = (serp(Math.round(a.x * 2), Math.round(b.y * 2), 9) - 0.5) * Math.min(1.6, d * 0.22), L = []; let ret = 0;
    for (let i = 1; i < n; i++) {
      const t = i / n, e = Math.sin(t * Math.PI) * eg, x = a.x + dx * d * t - dy * e, y = a.y + dy * d * t + dx * e, cx = Math.round(x), cy = Math.round(y);
      if (engel(cx, cy)) { ret++; continue; }
      if (dolu.has(ak(cx, cy))) continue;
      const r = serp(cx * 7 + i, cy * 5, 11);
      L.push({ ad: r < 0.16 ? 'y_tas2' : YAMA[(r * 997 | 0) % 3], gx: x, gy: y, f: serp(cx, cy, 12) < 0.5 });
    }
    if (ret <= n * 0.25) out.push(...L);
  }
}
