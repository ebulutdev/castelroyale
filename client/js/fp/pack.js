// Varlık okuyucu. .kfp paketi (art/fp/common.py → Pack yazar): 'KFP1' | u32 json boyu | json | ikili veri
import { Texture } from '../../vendor/three.module.js';
import { sirayla } from './jobs.js';

const TYPES = { f4: Float32Array, u4: Uint32Array, u2: Uint16Array, i2: Int16Array, u1: Uint8Array, i1: Int8Array };
const cache = new Map();

/** { meta, get(ad) -> TypedArray | null }. Aynı adres ikinci kez indirilmez. */
export function loadPack(address) {
  const url = new URL(address, self.document?.baseURI || location.href).href;    // göreli ve tam adres aynı kopyayı verir (iş parçacığında belge yok)
  if (cache.has(url)) return sirayla(cache.get(url));
  const job = fetch(url).then(async (r) => {
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    const buf = await r.arrayBuffer();
    if (new TextDecoder().decode(new Uint8Array(buf, 0, 4)) !== 'KFP1') throw new Error(`${url}: KFP1 değil`);
    const n = new DataView(buf).getUint32(4, true);
    const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n)));
    const base = 8 + n;
    return {
      meta,
      get(name) {
        const a = meta.arrays[name];
        return a ? new TYPES[a[0]](buf, base + a[1], a[2]) : null;
      },
    };
  });
  job.catch(() => cache.delete(url));
  cache.set(url, job);
  return sirayla(job);
}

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

/** Sahne kapanınca indirilen paketleri bellekten bırak */
export const clearPacks = () => cache.clear();
