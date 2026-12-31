// Resim indirme ve çözme: iş parçacığında (resim_is.js) da ana tarafta da çalışır, başka modüle bağlı değildir.

/** Ekran kartı kademesine göre doku kenarı: yüksekte tam, dengelide yarım (en az 1024), düşükte çeyrek (en az 512) */
export const dokuKenari = (kenar, gTier) => (gTier === 'eco' ? Math.min(kenar, Math.max(512, kenar / 4)) : gTier === 'balanced' ? Math.min(kenar, Math.max(1024, kenar / 2)) : kenar);

const DUZ = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };

/** gTier verilirse büyük resim kademeye göre küçülür */
export async function resimCoz(url, opt, gTier) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const bmp = await createImageBitmap(await r.blob(), { ...DUZ, ...opt });
  const kenar = Math.max(bmp.width, bmp.height), oran = dokuKenari(kenar, gTier) / kenar;
  if (oran === 1) return bmp;
  const kucuk = await createImageBitmap(bmp, { ...DUZ, resizeWidth: Math.round(bmp.width * oran), resizeHeight: Math.round(bmp.height * oran), resizeQuality: 'medium' });
  bmp.close();
  return kucuk;
}
