// Komutan gözü: hazırlık oyunun karesini tutmasın. Hesap ayrı iş parçacığına (compute), ana iş parçacığında kalan iş dilimlere (slicer).
// İş dosyaları (*_data.js) build(iş) işlevini dışa açar ve sonunda serve(build) çağırır.

export const nextFrame = () => new Promise((r) => (document.hidden ? setTimeout(r, 0) : requestAnimationFrame(r)));

let last = Promise.resolve();
/** Ağır bir adımdan önce beklenir: modüller aynı anda hazırlansa da bir karede yalnız bir adım çalışır */
export const turn = () => (last = last.then(nextFrame));

/** Uzun hazırlığı dilimlere böler: dönen işlev, dilim ms'yi aştıysa sıra bekletir */
export function slicer(ms = 5) {
  let t0 = performance.now();
  return async () => { if (performance.now() - t0 > ms) { await turn(); t0 = performance.now(); } };
}

/** Ana tarafta: iş dosyasının sonucu. İş parçacığı açılamazsa aynı hesap burada yapılır. */
export function compute(file, job) {
  const url = new URL(file, import.meta.url).href;
  return new Promise((ok, no) => {
    const w = new Worker(url, { type: 'module' });
    const end = (f, v) => { w.terminate(); f(v); };
    w.onmessage = ({ data }) => (data.error ? end(no, new Error(data.error)) : end(ok, data));
    w.onerror = (e) => end(no, new Error(e.message || 'açılamadı'));
    w.postMessage(job);
  }).catch(async (e) => { console.warn(`[fp] ${file} iş parçacığı:`, e.message); return (await import(url)).build(job); });
}

/** Sonuçtaki bütün tamponlar ve resimler kopyalanmadan devredilir */
function buffers(o, out = new Set()) {
  for (const v of Object.values(o)) if (ArrayBuffer.isView(v)) out.add(v.buffer); else if (v instanceof ImageBitmap) out.add(v); else if (v && typeof v === 'object') buffers(v, out);
  return out;
}

/** İş parçacığı tarafı; dosya ana tarafta da yüklenebildiği için orada bir şey yapmaz */
export function serve(build) {
  if (typeof document === 'undefined') self.onmessage = async ({ data }) => {
    try { const r = await build(data); self.postMessage(r, [...buffers(r)]); } catch (e) { self.postMessage({ error: String(e?.stack || e) }); }
  };
}
