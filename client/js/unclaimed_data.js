// Sahipsiz toprakların gece karanlığı: çokgenler → bulanık maske. Bulanıklık ana iş parçacığında ~34 ms tutuyordu;
// iş parçacığında çizilir (fp/jobs.js compute). İş: { polys: Float32Array[], w, h, blur }, çokgen noktaları doku pikselinde.
import { serve } from './fp/jobs.js';

const tuval = (w, h) => {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  return Object.assign(document.createElement('canvas'), { width: w, height: h });
};

export async function build({ polys, w, h, blur }) {
  const src = tuval(w, h), sc = src.getContext('2d');
  sc.fillStyle = '#0c1630';
  for (const p of polys) {
    sc.beginPath();
    sc.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) sc.lineTo(p[i], p[i + 1]);
    sc.closePath();
    sc.fill();
  }
  const out = tuval(w, h), ctx = out.getContext('2d');
  if ('filter' in ctx) {
    ctx.filter = `blur(${blur}px)`;
    ctx.drawImage(src, 0, 0);
    ctx.filter = 'none';
  } else {
    // filter desteklemeyen tarayıcı: küçült-büyüt (bilinear) ile yaklaşık bulanıklık
    const tiny = tuval(Math.max(1, Math.round(w / 8)), Math.max(1, Math.round(h / 8))), tc = tiny.getContext('2d');
    tc.drawImage(src, 0, 0, tiny.width, tiny.height);
    ctx.drawImage(tiny, 0, 0, w, h);
  }
  // Siyah yerine çok koyu gece laciverti (zifiri ama ölü siyah değil)
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = '#01030a';
  ctx.fillRect(0, 0, w, h);
  return { image: await createImageBitmap(out) };
}

serve(build);
