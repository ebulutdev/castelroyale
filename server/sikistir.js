// Metin dosyalarını (betik, biçim, veri) sıkıştırıp sunar: ilk istekte brotli ya da gzip ile küçültülür, sonuç bellekte kalır.
// Dosya değişince yeniden sıkıştırılır. Görüntü, film ve ses zaten sıkışıktır; onlara express.static bakar.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { promisify } = require('util');

const TUR = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml' };
const EN_AZ = 1400;                       // bayt: tek ağ paketine sığan dosya küçültülmez
const br = promisify(zlib.brotliCompress), gz = promisify(zlib.gzip);
const YAP = {
  br: (b) => br(b, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 6, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: b.length } }),
  gzip: (b) => gz(b, { level: 6 }),
};

function sikistir(kok) {
  const sakli = new Map();                // dosya + yöntem → { damga, is }: aynı anda gelen istekler tek sıkıştırmayı bekler
  return async (req, res, next) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || req.headers.range) return next();
    let yol;
    try { yol = decodeURIComponent(req.path); } catch { return next(); }
    if (yol.endsWith('/')) yol += 'index.html';
    const tur = TUR[path.extname(yol)], dosya = path.join(kok, yol);
    if (!tur || yol.includes('/.') || yol.includes('\0') || !dosya.startsWith(kok + path.sep)) return next();
    const yontem = req.acceptsEncodings('br') || req.acceptsEncodings('gzip');      // tarayıcı gzip'i önce yazar, brotli daha küçüktür
    if (!YAP[yontem]) return next();
    try {
      const st = await fs.promises.stat(dosya);
      if (!st.isFile() || st.size < EN_AZ) return next();
      // Windows'ta /A.js ile /a.js aynı dosyadır: gerçek adıyla, tek kez saklanır
      const ad = `${yontem}:${await fs.promises.realpath(dosya)}`;
      const damga = `${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}`;
      let k = sakli.get(ad);
      if (k?.damga !== damga) sakli.set(ad, k = { damga, is: fs.promises.readFile(dosya).then(YAP[yontem]) });
      const govde = await k.is.catch((e) => { sakli.delete(ad); throw e; });
      res.set({ 'Content-Type': `${tur}; charset=utf-8`, 'Content-Encoding': yontem, 'Cache-Control': 'public, max-age=0', ETag: `W/"${damga}-${yontem}"`, 'Last-Modified': st.mtime.toUTCString() });
      res.vary('Accept-Encoding');
      res.send(govde);                    // değişmediyse 304'ü express verir
    } catch { next(); }
  };
}

module.exports = { sikistir };
