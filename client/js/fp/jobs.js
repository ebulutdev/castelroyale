// Komutan gözü: hazırlık oyunun karesini tutmasın. Hesap ayrı iş parçacığına (compute), ana iş parçacığında kalan iş dilimlere (slicer).
// İş dosyaları (*_data.js) build(iş) işlevini dışa açar ve sonunda serve(build) çağırır.

export const nextFrame = () => new Promise((r) => (document.hidden ? setTimeout(r, 0) : requestAnimationFrame(r)));

// Hazırlık sırası: bekleyenler tek tek uyandırılır ve bir karede KARE_MS dolunca kalanlar sonraki kareye kalır.
// Böylece aynı anda hazırlanan modüllerin ağır adımları üst üste binmez, hafif adımlar da boşuna kare beklemez.
const KARE_MS = 4, sira = [];
let donuyor = false, kanal = null, uyan = null;

/** Uyandırılanın eşzamanlı işi bitince döner (zamanlayıcının 4 ms alt sınırı olmadan) */
const gorevSonu = () => new Promise((r) => {
  if (!kanal) { kanal = new MessageChannel(); kanal.port1.onmessage = () => uyan(); }
  uyan = r;
  kanal.port2.postMessage(0);
});

// Oyuncu kuşbakışını kaydırır ya da yakınlaştırırken sıradaki iş bekletilir: tek parça bir derleme ya da yükleme (zayıf
// işlemcide 100 ms'yi aşabilir) duran görüntüde sezilmez, kayan görüntüde takılma olur. Kamera hiç durmasa da iş biter.
const DURGUN_MS = 200, BEKLE_MS = 8000;
let kayiyor = null, kaydi = 0, bekledi = 0;
/** kayiyor(): son çağrıdan beri kuşbakışı kamerası oynadı mı (index.js verir) */
export const kamerayiBekle = (f) => { kayiyor = f; };

async function kareBekle() {
  for (let once = performance.now(); ;) {
    await nextFrame();
    if (!kayiyor) return;
    const t = performance.now();
    if (kayiyor()) kaydi = t;
    if (t - kaydi > DURGUN_MS) { bekledi = 0; return; }
    if (bekledi > BEKLE_MS) return;              // sürekli kaydırıyor: kamera bir kez durana dek artık beklenmez
    bekledi += t - once; once = t;
  }
}

async function dondur() {
  donuyor = true;
  while (sira.length) {
    await kareBekle();
    for (const t0 = performance.now(); sira.length && performance.now() - t0 < KARE_MS;) { sira.shift()(); await gorevSonu(); }
  }
  donuyor = false;
}

/** Ağır bir adımdan önce beklenir */
export const turn = () => new Promise((r) => { sira.push(r); if (!donuyor) dondur(); });

/** İnen veri, işleyecek modüle sırası gelince verilir (iş parçacığında sıra yoktur) */
export const sirayla = async (is) => { const v = await is; if (typeof document !== 'undefined') await turn(); return v; };

/** Uzun hazırlığı dilimlere böler: dönen işlev, dilim ms'yi aştıysa sıra bekletir */
export function slicer(ms = 5) {
  let t0 = performance.now();
  return async () => { if (performance.now() - t0 > ms) { await turn(); t0 = performance.now(); } };
}

/** Ana tarafta: iş dosyasının sonucu. İş parçacığı açılamazsa aynı hesap burada yapılır. */
export function compute(file, job) {
  const url = new URL(file, import.meta.url).href;
  return sirayla(new Promise((ok, no) => {
    const w = new Worker(url, { type: 'module' });
    const end = (f, v) => { w.terminate(); f(v); };
    w.onmessage = ({ data }) => (data.error ? end(no, new Error(data.error)) : end(ok, data));
    w.onerror = (e) => end(no, new Error(e.message || 'açılamadı'));
    w.postMessage(job);
  }).catch(async (e) => { console.warn(`[fp] ${file} iş parçacığı:`, e.message); return (await import(url)).build(job); }));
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
