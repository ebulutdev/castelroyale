// .kfp paketi (art/fp/common.py → Pack yazar): 'KFP1' | u32 json boyu | json | ikili veri. İki bakış da okur, three istemez.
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

/** Sahne kapanınca indirilen paketleri bellekten bırak */
export const clearPacks = () => cache.clear();
/** Eski haritanın paketleri (map_<id>.kfp ve mevsimleri); [._] sayesinde m8, m8b'yi silmez */
export const dropPacks = (id) => { const re = new RegExp(`/map_${id}[._]`); for (const u of [...cache.keys()]) if (re.test(u)) cache.delete(u); };
