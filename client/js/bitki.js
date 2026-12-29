// Haritaya çizilmiş ağaç, kaya ve köprülerin kapladığı yer: yapı çevresinin eşyaları (cevre.js) üstlerine binmesin.
// assets/fp/bitki_<harita>.json'u scripts/bitki.mjs harita paketinden çıkarır. Yalnız görüntü işidir; sunucu bilmez.
import { store } from './store.js';

const R2 = Math.SQRT1_2, hazir = new Map();

/** Haritanın doluluğunu store.bitki(gx, gy) → bool olarak açar, ölülerin yerini store.bitki.olu'ya koyar; dosya inene dek (ya da yoksa) her yer boş sayılır */
export async function bitkiYukle(id) {
  if (!hazir.has(id)) hazir.set(id, fetch(`assets/fp/bitki_${id}.json`).then((r) => (r.ok ? r.json() : null)).then((d) => {
    if (!d) return null;
    const b = Uint8Array.from(atob(d.b64), (c) => c.charCodeAt(0));
    const f = (gx, gy) => {
      const i = Math.floor(((gx - gy) * R2 - d.x0) / d.adim), j = Math.floor(((gx + gy) * R2 - d.z0) / d.adim);
      if (i < 0 || j < 0 || i >= d.cols || j >= d.rows) return false;
      const k = j * d.cols + i;
      return (b[k >> 3] >> (k & 7) & 1) === 1;
    };
    f.olu = (d.olu || []).map(([ad, gx, gy]) => ({ ad, gx, gy, r: 0.4 }));
    return f;
  }).catch(() => null));
  for (const k of hazir.keys()) if (k !== id) hazir.delete(k);      // her maç başka harita: eskiler birikmesin
  store.bitki = null;
  const f = await hazir.get(id);
  if (store.mapId !== id) return;          // bu arada başka harita istendi
  store.bitki = f;
  store.scene?._cevreIste?.();
}
