// Varlık okuyucu: resim ve doku burada, .kfp paketi kfp.js'te
import { Texture } from '../../vendor/three.module.js';
export { loadPack, clearPacks } from './kfp.js';

/** Resmi ana iş parçacığını tutmadan indirip çözer */
export async function loadBitmap(url, opt) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...opt });
}

/** Resim → doku; ekran kartına geçince ana bellekteki kopyası bırakılır */
export async function loadTexture(url) {
  const bmp = await loadBitmap(url, { imageOrientation: 'flipY' }), t = new Texture(bmp);
  t.flipY = false;
  t.onUpdate = () => { bmp.close(); t.onUpdate = null; };
  t.needsUpdate = true;
  return t;
}
