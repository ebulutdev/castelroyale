// Yayın katmanı (saydam, 30 fps): node ust.mjs <parça> <parça sayısı>   ya da --foto t1,t2
import fs from 'node:fs'; import { spawn } from 'node:child_process'; import { createRequire } from 'node:module'; const V = process.env.V || '', { CEKIM, KAYIT, YAYIN, SURE } = await import(`./cekimler${V}.mjs`);
const { chromium } = createRequire('C:/Users/pc/claude-animation-skills/kit/')('playwright-core'), IS = 'C:/Users/pc/kule-yayin', F = 'C:/Users/pc/claude-animation-skills/kit/fonts/';
const K = JSON.parse(fs.readFileSync(KAYIT)), M = JSON.parse(fs.readFileSync(IS + `/metin${V}.json`)).flatMap((m) => m.alt), klip = Object.fromEntries(CEKIM.map((c) => [c.ad, JSON.parse(fs.readFileSync(`${IS}/klip${V}/${c.ad}.json`)).saat]));
const kare = (T) => { const c = CEKIM.findLast((c) => T >= c.bas - 1e-6), s = klip[c.ad], mt = s[Math.min(s.length - 1, Math.round((T - c.bas) * 60))], B = K.bolum[c.bolum]; let i = B.zaman.findLastIndex((t) => t <= mt); return { T, ad: c.ad, tur: c.tur, mt, d: B.durum[Math.max(0, i)], alt: M.find((a) => T >= a[0] && T < a[1]) || null, harita: haritaKare(T, mt) }; };
// Sinema haritası: müttefik birliklerin ortalama yeri (ekran pikseli) ve geldikleri yol
const HR = YAYIN.harita, harita = (() => { if (!HR) return null; const c = CEKIM.find((q) => q.ad === HR.ad), B = K.bolum[c.bolum], s = klip[c.ad], ad = Object.fromEntries(Object.entries(B.init.players).map(([i, p]) => [i, p.nickname])), st = new Map(), iz = []; let ky;
  B.paket.forEach((q, n) => { const p = JSON.parse(q), t = B.zaman[n]; if (p.uk) { ky = p.uk; st.clear(); for (const u of p.units) st.set(u.id, { ...u }); } for (const id of p.ur || []) st.delete(id);
    if (p.u) for (let i = 0; i < p.u.length;) { const id = p.u[i++], m = p.u[i++]; let o = st.get(id); if (!o) st.set(id, (o = { id })); for (let k = 0; k < 52; k++) if (Math.floor(m / 2 ** k) % 2) o[ky[k]] = p.u[i++]; }
    if (t > s[0] - 1 && t < s.at(-1) + 0.5) iz.push([t, HR.birlik.map((h) => { const L = [...st.values()].filter((u) => ad[u.o] === h.ad); return L.length > 5 ? [L.reduce((a, u) => a + u.x, 0) / L.length, L.reduce((a, u) => a + u.y, 0) / L.length] : null; })]); });
  const kam = new Function('return ' + c.kare)(); return { c, iz, kam }; })();
const haritaKare = (T, mt) => { if (!harita || T < harita.c.bas || T >= harita.c.bas + harita.c.sure) return null; const v = T - harita.c.bas, k = harita.kam(v), px = (x, y) => [540 + (x - k.x) * 5 * k.z, 960 + (y - k.y) * 5 * k.z], h = HR.hedef;
  return { v, sure: harita.c.sure, hedef: { ...h, p: px(h.x * 13.5765, h.z * 9.6) }, birlik: HR.birlik.map((b, i) => { const yol = harita.iz.filter((q) => q[0] <= mt && q[1][i]).map((q) => px(...q[1][i])); return { ...b, yol }; }) }; };
const f64 = (n) => fs.readFileSync(F + n).toString('base64');
const br = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true }), pg = await br.newPage();
await pg.setContent(`<style>${[[600, 'inter-600-normal.woff2'], [700, 'inter-700-normal.woff2'], [500, 'inter-500-normal.woff2']].map(([w, n]) => `@font-face{font-family:I;font-weight:${w};src:url(data:font/woff2;base64,${f64(n)})}`).join('')}</style>`);
await pg.evaluate(async (YAYIN) => {
  for (const w of [500, 600, 700]) await document.fonts.load(`${w} 30px I`, 'Aa'); const c = Object.assign(document.createElement('canvas'), { width: 1080, height: 1920 }), x = c.getContext('2d');
  const yaz = (s, X, Y, b, w = 600, r = '#fff', h = 'left', a = 1) => { x.globalAlpha = a; x.font = `${w} ${b}px I, "Segoe UI"`; x.textAlign = h; x.fillStyle = r; x.fillText(s, X, Y); x.globalAlpha = 1; };
  const kutu = (X, Y, W, H, R, r) => { x.beginPath(); x.roundRect(X, Y, W, H, R); x.fillStyle = r; x.fill(); }, yum = (k) => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };
  const SOHBET = YAYIN.sohbet, PAL = ['#ffb259', '#8fd3ff', '#b7f08a', '#d9b3ff', '#ff9db0', '#ffe27a'], RENK = Object.fromEntries([...new Set(SOHBET.map((q) => q[1]))].map((a, i) => [a, PAL[i % 6]]));
  window.ciz = (k) => {
    const { T, d, mt } = k; x.clearRect(0, 0, 1080, 1920); x.shadowColor = 'transparent';
    // Üstte ve altta okunurluk için çok hafif karartma
    let g = x.createLinearGradient(0, 0, 0, 420); g.addColorStop(0, 'rgba(0,0,0,.42)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 1080, 420);
    g = x.createLinearGradient(0, 1150, 0, 1920); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.45, 'rgba(0,0,0,.34)'); g.addColorStop(1, 'rgba(0,0,0,.5)'); x.fillStyle = g; x.fillRect(0, 1150, 1080, 770);
    if (YAYIN.sinema) {
      const golge = (b) => { x.shadowColor = b ? 'rgba(0,0,0,.7)' : 'transparent'; x.shadowBlur = b; };
      for (const [a, b, m] of YAYIN.kart) { const za = yum((T - a) / .5) * (1 - yum((T - b + .5) / .5)); if (za > 0) { golge(14); yaz(m, 540, 330, 38, 600, '#fff', 'center', za); golge(0); } }
      if (k.harita) { const H = k.harita, gir = yum(H.v / .5), et = (p, ad, alt, r, dy) => { const X = Math.min(900, Math.max(190, p[0])); golge(12); yaz(ad, X, p[1] + dy, 40, 700, r, 'center', gir); yaz(alt, X, p[1] + dy + 36, 27, 600, '#fff', 'center', gir); golge(0); };
        const h = H.hedef.p, n = (H.v * .9) % 1; x.globalAlpha = (1 - n) * .8 * gir; x.lineWidth = 4; x.strokeStyle = '#ff5147'; x.beginPath(); x.ellipse(h[0], h[1], 70 + n * 90, (70 + n * 90) * .72, 0, 0, 7); x.stroke(); x.globalAlpha = 1;
        for (const b of H.birlik) { const L = b.yol; if (L.length < 2) continue; const u = L.at(-1); x.lineCap = x.lineJoin = 'round'; x.globalAlpha = .9 * gir; x.strokeStyle = b.renk; x.lineWidth = 6; x.setLineDash([2, 15]); x.lineDashOffset = -T * 60; x.beginPath(); x.moveTo(...u); const dx = h[0] - u[0], dy = h[1] - u[1], d = Math.hypot(dx, dy); x.moveTo(u[0] + dx / d * 95, u[1] + dy / d * 75); x.lineTo(h[0] - dx / d * 110, h[1] - dy / d * 85); x.stroke(); x.setLineDash([]); x.globalAlpha = 1; }
        et(h, H.hedef.ad, H.hedef.alt, H.hedef.renk, -265); for (const b of H.birlik) if (b.yol.length) et(b.yol.at(-1), b.ad, b.alt, b.renk, b.ad === 'Rowan' ? 175 : -165); }
      if (k.alt) { const [a, b, m] = k.alt, q = yum((T - a) / .16); golge(18); x.shadowOffsetY = 2; yaz(m, 540, 1400, 46, 600, '#fff', 'center', q); golge(0); x.shadowOffsetY = 0; }
      const B = YAYIN.bitis, so = yum((T - B[0]) / .7); if (so > 0) { golge(18); yaz(B[1], 540, 400, 50, 700, '#fff', 'center', so); yaz(B[2], 540, 456, 30, 600, '#fff', 'center', so * .85); golge(0); }
      const kr = Math.max(0, yum((T - YAYIN.sure + .55) / .5)); if (kr > 0) { x.globalAlpha = kr; x.fillStyle = '#000'; x.fillRect(0, 0, 1080, 1920); x.globalAlpha = 1; }
      for (const [t0, g0] of YAYIN.parla) { const p = T - t0; if (p >= 0 && p < .28) { x.globalAlpha = g0 * (1 - p / .28) ** 2; x.fillStyle = '#fff6e6'; x.fillRect(0, 0, 1080, 1920); x.globalAlpha = 1; } }
      return c.toDataURL('image/png').slice(22);
    }
    // Skor tablosu
    const Y = 218, tek = YAYIN.tekrar.includes(k.ad), SOL = YAYIN.taraf[0], SAG = YAYIN.taraf2 && T >= YAYIN.taraf2.bas ? YAYIN.taraf2.sag : YAYIN.taraf[1]; kutu(150, Y, 780, 92, 20, 'rgba(12,14,20,.72)'); kutu(150, Y + 18, 6, 56, 3, SOL.renk); kutu(924, Y + 18, 6, 56, 3, SAG.renk);
    const s = Math.floor(mt), taraf = (sol, ad, kale, ordu, r) => { const X = sol ? 178 : 902, h = sol ? 'left' : 'right'; yaz(ad, X, Y + 38, 25, 700, '#fff', h); yaz(`${ordu} ${ordu === 1 ? 'unit' : 'units'}`, sol ? 440 : 640, Y + 38, 21, 600, ordu === 0 ? '#ff6b61' : '#d5dae4', sol ? 'right' : 'left');
      const W = 262, bx = sol ? 178 : 902 - W; kutu(bx, Y + 58, W, 10, 5, 'rgba(255,255,255,.16)'); if (kale > 0) { const w = Math.max(10, W * kale / 100); kutu(sol ? bx : bx + W - w, Y + 58, w, 10, 5, kale < 30 ? '#ff5147' : r); } };
    taraf(true, SOL.ad, d[SOL.i], d[SOL.i + 1], SOL.renk); taraf(false, SAG.ad, d[SAG.i], d[SAG.i + 1], SAG.renk);
    // Komutanın canı
    if (YAYIN.kmt && T >= YAYIN.kmt.bas) { const c = d[YAYIN.kmt.i], az = c < 30, w = 300, X = 540 - w / 2, yy = Y + 112; kutu(X - 18, yy, w + 36, 46, 14, 'rgba(12,14,20,.62)'); yaz('Commander', X, yy + 20, 18, 600, '#d5dae4'); yaz(`${c}%`, X + w, yy + 20, 19, 700, az ? '#ff6b61' : '#fff', 'right'); kutu(X, yy + 29, w, 7, 3.5, 'rgba(255,255,255,.16)'); if (c) kutu(X, yy + 29, Math.max(7, w * c / 100), 7, 3.5, az ? '#ff5147' : '#7be08a'); } yaz(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, 540, Y + 55, 30, 700, '#fff', 'center');
    // Yayın etiketi / komutan kamerası / tekrar
    const E = Y - 26; if (tek) { kutu(150, E - 24, 116, 32, 8, '#fff'); yaz('REPLAY', 208, E, 21, 700, '#10131a', 'center'); } else { x.globalAlpha = .55 + .45 * Math.cos(T * 3.6) ** 2; x.beginPath(); x.arc(160, E - 7, 7, 0, 7); x.fillStyle = '#ff3b30'; x.fill(); yaz('LIVE', 177, E, 21, 700); }
    yaz(k.tur === 'goz' ? 'Commander cam' : 'Vowguard', 930, E, 21, 600, '#fff', 'right', .85);
    // Zaman atlaması
    for (const [a, b, ust, alt] of YAYIN.hedef || []) { const za = yum((T - a) / .3) * (1 - yum((T - b + .3) / .3)); if (za > 0) { x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 14; yaz(ust, 540, 446, 26, 600, '#fff', 'center', za); yaz(alt, 540, 492, 36, 700, '#fff', 'center', za); x.shadowColor = 'transparent'; x.shadowBlur = 0; } }
    const AT = YAYIN.atla || [1e9, 1e9, ''], za = yum((T - AT[0]) / .15) * (1 - yum((T - AT[1] + .25) / .25)); if (za > 0) { x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 14; yaz(AT[2], 540, YAYIN.kmt ? 460 : 392, 32, 600, '#fff', 'center', za); x.shadowColor = 'transparent'; }
    // Altyazı
    if (k.alt) { const [a, b, m] = k.alt, q = yum((T - a) / .1); x.shadowColor = 'rgba(0,0,0,.75)'; x.shadowBlur = 16; x.shadowOffsetY = 2; yaz(m, 540, 1318 + (1 - q) * 8, 48, 700, '#fff', 'center', q); x.shadowColor = 'transparent'; x.shadowOffsetY = 0; }
    // Sohbet: son üç satır
    const L = SOHBET.filter((q) => q[0] <= T).slice(-3); L.forEach((q, i) => { const alt = L.length - 1 - i, son = L.at(-1), kay = 1 - yum((T - son[0]) / .18), y = 1500 - alt * 38 + kay * 38 * (alt >= 0 ? 1 : 0), yas = T - q[0], a = (alt === 0 ? 1 - kay : 1) * (alt === 2 ? .5 + .4 * kay : .9) * (1 - yum((yas - 5) / .8)); if (a <= 0) return; x.shadowColor = 'rgba(0,0,0,.7)'; x.shadowBlur = 8; yaz(q[1], 64, y, 25, 700, RENK[q[1]], 'left', a); x.font = '700 25px I'; const w = x.measureText(q[1]).width; yaz(q[2], 64 + w + 12, y, 25, 500, '#fff', 'left', a); x.shadowColor = 'transparent'; });
    // Sonuç
    const so = yum((T - YAYIN.son[0]) / .35); if (so > 0) { x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = 18; yaz(YAYIN.son[1], 540, YAYIN.kmt ? 460 : 420 - (1 - so) * 10, 46, 700, '#fff', 'center', so); x.shadowColor = 'transparent'; }
    // Tekrar geçişi: çapraz mavi-beyaz şerit
    for (const t0 of YAYIN.gecis) { const p = (T - t0 + .2) / .4; if (p > 0 && p < 1) { const X = -1900 + p * 4300; for (const [o, w, r] of [[0, 1500, YAYIN.serit || '#1c4fd6'], [1500, 130, '#fff'], [-90, 70, '#ffd91a']]) { x.beginPath(); x.moveTo(X + o + 420, 0); x.lineTo(X + o + w + 420, 0); x.lineTo(X + o + w - 420, 1920); x.lineTo(X + o - 420, 1920); x.fillStyle = r; x.fill(); } } }
    // Darbe parlaması
    for (const [t0, g0] of YAYIN.parla) { const p = T - t0; if (p >= 0 && p < .28) { x.globalAlpha = g0 * (1 - p / .28) ** 2; x.fillStyle = '#fff6e6'; x.fillRect(0, 0, 1080, 1920); x.globalAlpha = 1; } }
    return c.toDataURL('image/png').slice(22);
  };
}, { ...YAYIN, sure: SURE });
const FP = 60, fo = process.argv.indexOf('--foto');
if (fo > 0) for (const t of process.argv[fo + 1].split(',').map(Number)) fs.writeFileSync(`${IS}/foto${V}/ust_${t}.png`, Buffer.from(await pg.evaluate((k) => ciz(k), kare(t)), 'base64'));
else { const [p, n] = process.argv.slice(2).map(Number), a = Math.round(SURE * 60 * p / n), b = Math.round(SURE * 60 * (p + 1) / n), ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'png', '-framerate', String(FP), '-i', '-', '-c:v', 'qtrle', `${IS}/ust${V}_${p}.mov`], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let i = a; i < b; i++) if (!ff.stdin.write(Buffer.from(await pg.evaluate((k) => ciz(k), kare(i / FP)), 'base64'))) await new Promise((r) => ff.stdin.once('drain', r)); ff.stdin.end(); await new Promise((r) => ff.on('close', r)); }
await br.close();
