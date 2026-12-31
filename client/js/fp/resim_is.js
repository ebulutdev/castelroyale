// Resimleri ayrı iş parçacığında sırayla indirir, çözer ve gerekirse küçültür (pack.js loadBitmap); hazır resim kopyalanmadan devredilir.
import { resimCoz } from './resim.js';

let sira = Promise.resolve();
self.onmessage = ({ data: { no, url, opt, gTier } }) => {
  sira = sira.then(() => resimCoz(url, opt, gTier)).then((bmp) => self.postMessage({ no, bmp }, [bmp]), (e) => self.postMessage({ no, hata: String(e?.message || e) }));
};
