// Açılış işçisi: ana iş parçacığını bekletecek işler burada biter (js/acilis.js yönetir).
//   isit  ilk WebGL bağlamı (tarayıcının ekran kartı süreci ancak o zaman uyanır) ve ağır gölgelendiriciler:
//         sürücü önbelleğine girer, oyun aynı kaynağı derlerken beklemez
//   birak ısıtma bitti: bağlam kapanır
//   coz   sıkıştırılmış görüntüyü çözer, şeritlere böler; oyuna yalnız şeridi dokuya yazmak kalır
let gl = null;

const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

// nitelik: bindAttribLocation adları. Önbellek anahtarına girer, oyundakiyle aynı olmalı
function baslat([vs, fs, nitelik]) {
  const p = gl.createProgram();
  for (const [tur, kaynak] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(tur);
    gl.shaderSource(s, kaynak); gl.compileShader(s); gl.attachShader(p, s);
  }
  nitelik?.forEach((ad, i) => gl.bindAttribLocation(p, i, ad));
  gl.linkProgram(p);
  return p;
}
/** Sonucu hemen sormak ekran kartı sürecini derleme bitene kadar tutar, o sırada film de duruyordu: bitti mi diye ara ara bakılır */
async function derle(kaynaklar) {
  const ek = gl.getExtension('KHR_parallel_shader_compile'), ayni = (navigator.hardwareConcurrency || 4) > 6 ? 4 : 2;
  let i = 0;
  await Promise.all(Array.from({ length: ayni }, async () => {
    while (i < kaynaklar.length) {
      const p = baslat(kaynaklar[i++]);
      while (ek && !gl.getProgramParameter(p, ek.COMPLETION_STATUS_KHR)) await bekle(6);
      gl.getProgramParameter(p, gl.LINK_STATUS);
    }
  }));
}

onmessage = async ({ data: d }) => {
  try {
    if (d.is === 'isit') {
      gl ||= new OffscreenCanvas(1, 1).getContext('webgl', { powerPreference: 'high-performance' });      // oyunun bağlamıyla aynı kart (iki kartlı bilgisayar)
      if (gl && d.kaynak) await derle(d.kaynak);
      gl?.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));   // ekran kartı süreci önündeki işi bitirsin
      const ek = gl?.getExtension('WEBGL_debug_renderer_info');
      postMessage({ id: d.id, kart: ek ? gl.getParameter(ek.UNMASKED_RENDERER_WEBGL) : '' });      // adı ana iş parçacığında sormak ~50 ms bekletir
      return;
    }
    if (d.is === 'birak') { gl?.getExtension('WEBGL_lose_context')?.loseContext(); gl = null; return; }
    const tam = await createImageBitmap(d.blob, { premultiplyAlpha: 'premultiply' });
    const W = tam.width, H = tam.height, boy = Math.max(64, Math.floor(d.parca / W)), serit = [];
    if (boy >= H) serit.push(tam);
    else {
      for (let y = 0; y < H; y += boy) serit.push(await createImageBitmap(tam, 0, y, W, Math.min(boy, H - y)));
      tam.close();
    }
    postMessage({ id: d.id, w: W, h: H, boy, serit }, serit);
  } catch (e) { postMessage({ id: d.id, hata: String(e?.message || e) }); }
};
