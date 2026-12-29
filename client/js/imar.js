// Bölgenin imarı: karakol (ya da kale) ve öteki binalar yükseldikçe bölge gelişir; yollar, çim ve bina çevresi bu kademeye bakar.
// Yalnız görüntüdür, sunucu bilmez. Saf hesap: aynı yapılar her oyuncuda aynı kademeyi verir.

const KULE = { 3: 2, 4: 3, 5: 4, 6: 4 };          // savunma kulesinin seviyesi yoktur: türü ne kadar ileriyse o kadar
const MERKEZ = 0.45, DIGER = 0.55, TAM = 15;      // TAM: öteki binaların toplamı buna varınca payları dolar (üç tane Sv.5 kamp)
const merkezMi = (c) => c === 99 || c === 17;

/** Yapının seviyesi: kale ve kamp 1..5, kule 2..4, sur 0 */
export const seviye = (s) => (s.code === 99 || (s.code >= 11 && s.code <= 17) ? Math.min(5, Math.max(1, s.level || 1)) : KULE[s.code] || 0);

/** İki yapıyı bağlayan yolun kademesi, 1..5 */
export const yolKademe = (a, b) => Math.min(5, Math.max(1, Math.round((seviye(a) + seviye(b)) / 2)));

/** Bölge puanı (0..1) → kademe (1..5) */
export const kademe = (puan) => 1 + Math.floor(Math.min(1, Math.max(0, puan)) * 4.99);

/**
 * @param structs [{ code, level, zoneId, ownerId }]
 * @returns Map: bölge no → { puan: 0..1, kademe: 1..5, ownerId }. Yalnız suru olan ya da boş bölge listede yoktur.
 */
export function imarHesapla(structs) {
  const Z = new Map();
  for (const s of structs) {
    const v = seviye(s);
    if (!v || s.zoneId === undefined || s.zoneId === null) continue;
    let z = Z.get(s.zoneId);
    if (!z) Z.set(s.zoneId, z = { puan: 0, kademe: 1, ownerId: s.ownerId, m: 0, d: 0 });
    if (merkezMi(s.code)) {          // iki merkez varsa yükseği merkez sayılır, öteki kampların arasına girer
      if (v > z.m) { z.d += z.m; z.m = v; z.ownerId = s.ownerId; } else z.d += v;
    } else z.d += s.code < 11 ? v * 0.25 : v;
  }
  for (const [id, z] of Z) {
    const puan = MERKEZ * z.m / 5 + DIGER * Math.min(1, z.d / TAM);
    Z.set(id, { puan, kademe: kademe(puan), ownerId: z.ownerId });
  }
  return Z;
}
