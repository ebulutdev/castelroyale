// Varlık okuyucu: resim ve doku burada, .kfp paketi kfp.js'te
import { Box2, Texture, Vector2 } from '../../vendor/three.module.js';
import { nextFrame, turn } from './jobs.js';
import { resimCoz } from './resim.js';
export { loadPack, clearPacks } from './kfp.js';

let is = null, no = 0, kapat = 0;
const bekleyen = new Map();           // iş numarası -> { ok, no, yedek }

function isci() {
  if (is) return is;
  is = new Worker(new URL('./resim_is.js', import.meta.url), { type: 'module' });
  is.onmessage = ({ data }) => {
    const b = bekleyen.get(data.no);
    bekleyen.delete(data.no);
    if (!bekleyen.size) kapat = setTimeout(() => { is?.terminate(); is = null; }, 10000);
    if (data.hata) b?.no(new Error(data.hata)); else b?.ok(data.bmp);
  };
  is.onerror = () => {                // iş parçacığı açılamadı: bekleyenler ana tarafta çözülür
    is = null;
    const L = [...bekleyen.values()];
    bekleyen.clear();
    for (const b of L) b.yedek().then(b.ok, b.no);
  };
  return is;
}

/** Resmi ayrı iş parçacığında indirip çözer: onlarca resim birden ana tarafta çözülünce kare düşüyordu */
export function loadBitmap(url, opt, gTier) {
  if (typeof document === 'undefined') return resimCoz(url, opt, gTier);      // *_data.js zaten iş parçacığında
  const adres = new URL(url, document.baseURI).href;
  clearTimeout(kapat);
  return new Promise((ok, hata) => {
    bekleyen.set(++no, { ok, no: hata, yedek: () => resimCoz(adres, opt, gTier) });
    isci().postMessage({ no, url: adres, opt, gTier });
  });
}

/** Resim → doku; ekran kartına geçince ana bellekteki kopyası bırakılır. gTier verilirse büyük resim kademeye göre küçülür */
export async function loadTexture(url, gTier) {
  const bmp = await loadBitmap(url, { imageOrientation: 'flipY' }, gTier);
  const t = new Texture(bmp);
  t.flipY = false;
  t.onUpdate = () => { bmp.close(); t.onUpdate = null; };
  t.needsUpdate = true;
  return t;
}

const SERIT = 1 << 21;            // karede en çok bu kadar piksel (8 MB): 4096'lık doku tek parçada kareyi düşürür

/** Dokuyu ekran kartına kare başına bir şerit yazar. suruyor() false dönerse yarıda bırakır. Küçük ya da daha önce yüklenmiş doku tek parça yoldan gider. */
export async function seritle(renderer, t, suruyor = () => true) {
  const r = t.image;
  if (!t.onUpdate || !(r instanceof ImageBitmap) || r.width * r.height <= SERIT) { renderer.initTexture(t); return; }
  const bitti = t.onUpdate, mip = t.generateMipmaps, W = r.width, H = r.height, boy = Math.max(1, Math.floor(SERIT / W));
  const src = new Texture(r), alan = new Box2(), yer = new Vector2();
  src.flipY = false; src.colorSpace = t.colorSpace; src.format = t.format; src.type = t.type;
  t.onUpdate = null;
  t.source.dataReady = false;                         // yalnız yer ayır
  renderer.initTexture(t);
  t.source.dataReady = true;
  t.generateMipmaps = false;
  try {
    for (let y = 0; y < H; y += boy) {
      await turn(); await nextFrame();
      if (!suruyor()) return;
      alan.min.set(0, y); alan.max.set(W, Math.min(H, y + boy)); yer.set(0, y);
      if (y + boy >= H) t.generateMipmaps = mip;      // son şeritten sonra küçük boylar
      renderer.copyTextureToTexture(src, t, alan, yer);
    }
  } finally { t.generateMipmaps = mip; src.dispose(); bitti?.(t); }
}
