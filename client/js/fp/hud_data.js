// Küçük haritanın zemini: seçili mevsimin tepeden görüntüsü küçültülüp denizle birleştirilir.
// hud.js bunu ayrı iş parçacığında çalıştırır (jobs.js); küçültme ve boyama oyunun karesini tutmaz.
import { loadPack, loadBitmap } from './pack.js';
import { serve } from './jobs.js';

/** Su altında kalan hücreler deniz rengi, kıyıda ince açık çizgi */
function seaMask({ meta: M, get }) {
  const hgt = get('height'), n = M.cols, m = M.rows, lvl = M.waterY * M.hScale, cv = new OffscreenCanvas(n, m);
  const g = cv.getContext('2d'), im = g.createImageData(n, m), d = im.data;
  for (let i = 0; i < n * m; i++) {
    const deep = (lvl - hgt[i]) / M.hScale;
    if (deep <= 0) continue;
    const o = i * 4, k = Math.min(1, deep / 1.5);
    d[o] = 62 - 34 * k; d[o + 1] = 116 - 52 * k; d[o + 2] = 142 - 52 * k; d[o + 3] = 170 + 85 * k;
  }
  g.putImageData(im, 0, 0);
  return cv;
}

/** { dir, mapId, season } → { image: ImageBitmap } (5 px/m) */
export async function build({ dir, mapId, season }) {
  const pack = await loadPack(`${dir}map_${mapId}.kfp`), M = pack.meta, w = Math.round((M.x1 - M.x0) * 5), h = Math.round((M.z1 - M.z0) * 5);
  const bmp = await loadBitmap(`${dir}map_${mapId}_${season}.webp`, { resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' });
  const cv = new OffscreenCanvas(w, h), g = cv.getContext('2d');
  g.filter = season === 'winter' ? 'brightness(.94) contrast(1.15)' : season === 'frost' ? 'brightness(1.2)' : 'brightness(1.55) contrast(.92)';   // kar zaten parlak
  g.drawImage(bmp, 0, 0);
  g.filter = 'none';
  g.drawImage(seaMask(pack), 0, 0, w, h);
  bmp.close();
  return { image: cv.transferToImageBitmap() };
}
serve(build);
