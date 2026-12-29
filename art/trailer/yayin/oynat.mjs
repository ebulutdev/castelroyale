// Kayıttan bir çekimi kare kare çizer: node oynat.mjs <çekim adı> [--foto=adet] [--olcek=1]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { spawn } from 'node:child_process'; import { createRequire } from 'node:module'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { goz, sine } from './moduller.js';
const { chromium } = createRequire('C:/Users/pc/claude-animation-skills/kit/')('playwright-core');
const BU = path.dirname(fileURLToPath(import.meta.url)), KOK = path.resolve(BU, '../../../client'), IS = 'C:/Users/pc/kule-yayin', V = process.env.V || '';
const ad = process.argv[2], opt = (k, d) => +(process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d), yon = opt('yon', 0), foto = opt('foto', 0) || yon, FPS = 60;
const { CEKIM, KAYIT, ISIK, hizAt: HIZ } = await import(pathToFileURL(path.join(BU, `cekimler${V}.mjs`))); const C = CEKIM.find((c) => c.ad === ad); if (!C) throw new Error('çekim yok: ' + ad);
const K = JSON.parse(fs.readFileSync(KAYIT)), B = K.bolum[C.bolum];
const TIP = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.woff2': 'font/woff2' };
const yama = C.tur === 'kus' ? {} : C.tur === 'goz' ? goz : sine;
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), m = u.match(/^\/js\/fp\/(\w+)\.js$/); r.setHeader('Cache-Control', 'no-store');
  if (u.includes('socket.io')) { r.setHeader('Content-Type', 'text/javascript'); return r.end(''); }
  if (m && yama[m[1]]) { r.setHeader('Content-Type', 'text/javascript'); return r.end(yama[m[1]]()); }
  let f = path.join(KOK, u === '/' ? 'index.html' : u); if (!f.startsWith(KOK) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
  r.setHeader('Content-Type', TIP[path.extname(f)] || 'application/octet-stream'); let b = fs.readFileSync(f);
  if (m?.[1] === 'units' && C.tur === 'sine') b = String(b).replace("(u.t === 'commander' && u.o === store.myPlayerId)", 'false');
  if (m?.[1] === 'structures' && V === '5') b = String(b).replace('bars.mesh.visible = n > 0;', 'bars.mesh.visible = false;');
  if (m?.[1] === 'units' && V === '5') b = String(b).replace('plates.commit();', 'plates.n = 0; plates.commit();');
  if (m?.[1] === 'index' && C.tur === 'sine') b = String(b).replace('fp.p.hp = h.hp;', 'fp.p.hp = h.mhp;');
  if (m?.[1] === 'structures') b = String(b) + '\nwindow.__yapiHazir = () => { if (busy || queue.length) return false; for (const q of all) for (const m of q.parts) if (!m.ready) return false; return true; };\n';
  if (m?.[1] === 'camera' && C.fov) b = String(b).replace('export const FOV = 72', `export const FOV = ${C.fov}`);
  // Işık seçimi: maçın hava ve gecesi yerine istenen ışık (savaşın kendisi değişmez)
  if (ISIK && u === '/js/weather.js') b = String(b).replace(/export function (rainAt|overcastAt|duskAt|stormAt|flashAt)\((.*?)\) \{/g, (h, f) => h + (f === 'flashAt' ? ' cak.k = 0; cak.age = -1; return cak;' : ` return ${ISIK[f] || 0};`));
  r.end(b);
}).listen(0);
await new Promise((ok) => srv.once('listening', ok));
const br = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling'] });
const hata = []; let kod = 0;
try {
  const page = await br.newPage({ viewport: { width: 1080, height: 1920 } }); page.setDefaultTimeout(90000);
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) hata.push(m.text().slice(0, 300)); }); page.on('pageerror', (e) => hata.push('PE ' + String(e.stack).slice(0, 400)));
  await page.addInitScript({ path: path.join(BU, 'sayfa.js') });
  if (V === '5') await page.addInitScript(() => { try { localStorage.setItem('kule_kan', 'az'); } catch {} });
  const BEN = C.ben ? Object.entries(B.init.players).find(([, p]) => p.nickname === C.ben)[0] : K.ben;
  const init = { ...B.init, myPlayerId: BEN }; await page.addInitScript(`Y.init = ${JSON.stringify(init)};`);
  await page.goto(`http://127.0.0.1:${srv.address().port}/`);
  await page.evaluate(async (tip) => {
    const { store } = await import('./js/store.js'); window.store = store; const bek = (f) => new Promise((ok, no) => { const t = performance.now(); (function b() { if (f()) ok(); else if (performance.now() - t > 80000) no(new Error('bekleme: ' + f)); else setTimeout(b, 50); })(); });
    await bek(() => store.scene && store.mode === 'playing' && store.scene.unitSprites); window.sahne = store.scene; window.bek = bek; if (tip) sahne._forceNight = tip.gece; sahne._spawnFloatText = () => null;
  }, C.isik || ISIK || null);
  // Çekimden önceki paketler olaysız uygulanır; son 2 sn normal akar
  const ISIN = C.isin ?? (C.tur === 'kus' ? 2 : 4), once = C.t0 - ISIN, i0 = B.zaman.findIndex((t) => t > once); 
  await page.evaluate((l) => { for (const s of l) { const p = JSON.parse(s); delete p.events; Y.soket.ver('continent:state', p); } }, B.paket.slice(0, i0));
  if (C.tur !== 'kus') await page.evaluate(async () => { const F = await import('./js/fp/index.js'); window.F = F; window.S = await import('./js/fp/state.js'); await bek(() => window.__fpCtx?.layer); const h = F.myHero(); if (!h) throw new Error('komutan yok'); const ok = await F.preloadFp(); if (!ok) throw new Error('göz yüklenmedi'); });
  await page.evaluate(() => new Promise((r) => setTimeout(r, 2500)));
  await page.evaluate(([kod, paket, zaman, once, t0, tur]) => {
    Y.paket = paket; Y.zaman = zaman; Y.i = 0; Y.mt = once; Y.cek = new Function('return ' + kod)(); Y.t0 = t0; Y.tur = tur;
    // Komutanın yolu ve vuruşları kayıttan önceden okunur
    const ben = store.myPlayerId, U = {}; let keys = null;
    const son = (id) => (U[id] ||= { x: null, y: null, fx: 0, fy: 1, iz: [] });
    Y.son = son; Y.U = U;
    Y.konum = (id, t) => { const z = U[id]?.iz; if (!z?.length) return null; let j = z.findIndex((q) => q[0] > t); if (j < 0) j = z.length; const a = z[Math.max(0, j - 1)], b = z[Math.min(z.length - 1, j)], k = b[0] > a[0] ? Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))) : 0; return { x: a[1] + (b[1] - a[1]) * k, y: a[2] + (b[2] - a[2]) * k, fx: a[3] + (b[3] - a[3]) * k, fy: a[4] + (b[4] - a[4]) * k }; };
    Y.don();
  }, [String(C.kare), B.paket.slice(i0), B.zaman.slice(i0), once, C.t0, C.tur]);
  // İz çözümü (Node tarafında): birimlerin x,y,fx,fy geçmişi
  const iz = (() => { const st = new Map(); let keys = null; const cik = {}; const komut = new Set(); const yaz = (id, o, t) => { if (C.takip?.includes(id)) (cik[id] ||= { o: 'takip', iz: [] }).iz.push([t, o.x, o.y, o.fx, o.fy]); else if (o.t === 'commander') { komut.add(id); (cik[id] ||= { o: o.o, iz: [] }).iz.push([t, o.x, o.y, o.fx, o.fy]); } };
    B.paket.forEach((s, n) => { const p = JSON.parse(s), t = B.zaman[n]; if (p.uk) { keys = p.uk; st.clear(); for (const u of p.units) st.set(u.id, { ...u }); }
      if (p.ur) for (const id of p.ur) st.delete(id);
      if (p.u) for (let i = 0; i < p.u.length;) { const id = p.u[i++], m = p.u[i++]; let o = st.get(id); if (!o) st.set(id, (o = { id })); for (let k = 0; k < 52; k++) if (Math.floor(m / 2 ** k) % 2) o[keys[k]] = p.u[i++]; }
      for (const [id, o] of st) yaz(id, o, t); }); return cik; })();
  const olay = B.paket.flatMap((s, n) => (JSON.parse(s).events || []).map((e) => ({ ...e, t: B.zaman[n] }))).filter((e) => e.t > C.t0 - 3 && e.t < C.t0 + 40);
  await page.evaluate(([iz, olay, tk, uy, ge]) => { Object.assign(Y.U, iz); Y.olay = olay; const ben = store.myPlayerId; Y.benim = (t) => { for (const id in iz) if (iz[id].o === ben) { const z = iz[id].iz; if (z[0][0] <= t + 0.2 && z.at(-1)[0] >= t - 0.2) return +id; } return null; };
    Y.rakip = (t) => { for (const id in iz) if (iz[id].o !== ben) { const z = iz[id].iz; if (z[0][0] <= t && z.at(-1)[0] >= t - 0.4) return +id; } return null; };
    Y.komutan = () => { const id = Y.benim(Y.mt), k = Y.konum(id, Y.mt); return k ? { x: k.x, y: k.y } : {}; }; Y.takip = tk; Y.uyarisiz = uy; Y.gece = ge; }, [iz, olay, C.takip || null, V >= '4', C.gece ? [...C.gece, C.sure] : null]);
  await page.evaluate(async (tur) => {
    const C2 = await import('./js/fp/coords.js'); const LX = C2.LX, LY = C2.LY; Y.LX = LX; Y.LY = LY; Y.C2 = C2; window.TH = Y;
    const yum = (a, b, k) => a + (b - a) * k; let vurulan = new Set();
    // Bir kare: maç saati hiz × 1/60 ilerler; zamanı gelen paketler verilir; kamera yazılır; oyun çizilir
    Y.kareCiz = (vt, hiz, bekle) => {
      const dt = hiz / 60; if (!bekle) Y.mt += dt;
      while (Y.i < Y.zaman.length && Y.zaman[Y.i] <= Y.mt) { const p = JSON.parse(Y.paket[Y.i++]); if (p.events) p.events = p.events.filter((e) => e.type !== 'bounty' && !(Y.uyarisiz && e.type === 'cast' && e.ownerId !== store.myPlayerId) && !(tur === 'kus' && ['spawn', 'heroSpawn', 'trained'].includes(e.type))); Y.soket.ver('continent:state', p); if (tur === 'kus') store.selectedUnitIds.clear(); }
      const id = Y.benim(Y.mt); let g = Y.konum(id, Y.mt - 0.08); if (Y.takip) { const L = Y.takip.map((q) => Y.konum(q, Y.mt - 0.08)).filter(Boolean); if (L.length) g = { x: L.reduce((a, q) => a + q.x, 0) / L.length, y: L.reduce((a, q) => a + q.y, 0) / L.length, fx: 0, fy: 1 }; }
      if (tur === 'goz' && g) {
        let yaw = C2.yawFromFacing(g.fx, g.fy), pitch = -0.08;
        const e = Y.olay.find((e) => e.type === 'melee' && e.a === id && e.t > Y.mt && e.t - Y.mt < 0.9); if (e) { yaw = C2.yawFromFacing(e.x1 - e.x0, e.y1 - e.y0); pitch = -0.16; }
        Y.hedef = { x: g.x / LX, z: g.y / LY, yaw, pitch };
        for (const e of Y.olay) { if (vurulan.has(e)) continue; const kal = e.t - Y.mt;
          if (e.type === 'melee' && e.a === id && kal < 0.26 && kal > -0.1) { vurulan.add(e); Y.vur = 1; }
          if (e.type === 'cast' && e.unitId === id && kal < 0.03 && kal > -0.2) { vurulan.add(e); Y.yetenek = e.ab; if (e.ab === 'spear') Y.nisan = Y.t + 300; }
          if (['warcry', 'shieldwall'].includes(e.type) && e.unitId === id && kal < 0.03 && kal > -0.2) { vurulan.add(e); Y.yetenek = e.type; } }
      }
      if (Y.gece) { const q = Math.min(1, Math.max(0, vt / Y.gece[2])); sahne._forceNight = Y.gece[0] + (Y.gece[1] - Y.gece[0]) * q; }
      const k = Y.cek(vt, Y, g); // çekimin kendi kamerası
      if (tur === 'kus') sahne._applyCamera(k.x * 5, k.y * 5, k.z);
      else if (tur === 'sine') { if (Y.sars && vt > Y.sars[1]) { const s = Y.sars[0] * 0.22 * Math.exp(-(vt - Y.sars[1]) * 3.2); k.by += s * Math.sin(vt * 61); k.bx += s * Math.sin(vt * 47 + 1); k.y += s * 0.4 * Math.sin(vt * 53 + 2); } if (Y.aci) { const c = Math.cos(Y.aci), n = Math.sin(Y.aci), ax = k.x - k.bx, az = k.z - k.bz; k.x = k.bx + ax * c + az * n; k.z = k.bz - ax * n + az * c; } const dx = k.bx - k.x, dz = k.bz - k.z, dy = k.by - k.y; Y.kamera = { x: k.x, y: k.y, z: k.z, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) }; }
      else if (k) { if (k.yaw !== undefined) Y.hedef.yaw = k.yaw; if (k.pitch !== undefined) Y.hedef.pitch = k.pitch; }
      if (tur === 'kus') for (const u of sahne.unitSprites.values()) { u.selRing?.setTexture('__DEFAULT'); u.prevRing?.setTexture('__DEFAULT'); }
      Y.odak = tur === 'kus' ? [k.x, k.y] : tur === 'sine' ? [k.bx * LX, k.bz * LY] : g ? [g.x, g.y] : null;
      Y.adim(dt * 1000);
    };
    Y.al = async (q) => { const c = tur === 'kus' ? sahne.game.canvas : __fpCtx.canvas; const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', q)); const a = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode.apply(null, a.subarray(i, i + 32768)); return btoa(s); };
    if (tur !== 'kus') { if (tur === 'goz') { const g = Y.konum(Y.benim(Y.mt), Y.mt); Y.hedef = { x: g.x / LX, z: g.y / LY, yaw: 0, pitch: 0 }; } else Y.kareCiz(-2, 1); if (!F.enterFp()) throw new Error('göze girilemedi'); }
  }, C.tur);
  // Isınma, gerçek beklemeyle (karo ve doku yüklensin)
  const IN = Math.max(1, Math.round(ISIN * 60) - 2); for (let i = 0; i < (ISIN < 4 && C.tur !== 'kus' ? 200 : 0); i++) { await page.evaluate(() => Y.kareCiz(-0.2, 1, true)); if (i % 6 === 0) await new Promise((r) => setTimeout(r, 40)); }
  for (let i = 0; i < IN; i++) { await page.evaluate(([v, d]) => Y.kareCiz(v, 1, d), [(i - IN) / 60, 0]); if (i % 6 === 0) await new Promise((r) => setTimeout(r, 40)); }
  // Oyun modelleri sırayla arka planda indirir; saat donukken o iş de durur. Hepsi yerleşmeden kare çekilmez.
  const hazirla = () => page.evaluate(async () => { const t = Y.gercek(); let n = 0; while (window.__yapiHazir && !window.__yapiHazir()) { if (Y.gercek() - t > 60000) throw new Error('yapı modelleri hazır olmadı'); Y.adim(0); n++; await new Promise((r) => Y.bekle(r, 15)); } return n; });
  if (C.tur !== 'kus') { let top = 0; for (let q = 0; q < 3; q++) { top += await hazirla(); for (let i = 0; i < 12; i++) { await page.evaluate(() => Y.kareCiz(-0.02, 0.02, true)); await new Promise((r) => setTimeout(r, 25)); } } console.log('bina kapısı', top, 'bekleme'); }
  await page.evaluate(([t, s]) => { Y.mt = t; Y.sars = s; }, [C.t0, C.sars && C.darbe ? [C.sars, C.darbe[0]] : null]); const odak = [];
  if (C.tur !== 'kus') console.log('kip', await page.evaluate(() => [S.fp.mode, window.__fpExitWhy, __fpCtx.quality.tier, __fpCtx.stats.w, __fpCtx.stats.h]));
  const N = Math.round(C.sure * FPS), hizAt = (v) => HIZ(C.hiz, v);
  const saat = []; let ff = null; fs.mkdirSync(IS + '/klip' + V, { recursive: true }); fs.mkdirSync(IS + '/foto' + V, { recursive: true });
  if (!foto) ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-', '-c:v', 'h264_nvenc', '-preset', 'p7', '-rc', 'vbr', '-cq', '14', '-b:v', '0', '-pix_fmt', 'yuv420p', `${IS}/klip${V}/${ad}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
  const t0 = Date.now(), sec = foto ? new Set(Array.from({ length: foto }, (_, i) => Math.round((i + 0.5) * N / foto))) : null;
  for (let i = 0; i < N; i++) {
    const v = i / FPS, al = !foto || sec.has(i);
    if (yon && i === Math.floor(N * opt('an', 0.5))) { for (let q = 0; q < 8; q++) { const b = await page.evaluate(async ([q, v]) => { Y.aci = q * Math.PI / 4; for (let j = 0; j < 3; j++) Y.kareCiz(v, 0.02, true); return Y.al(0.9); }, [q, v]); fs.writeFileSync(`${IS}/foto${V}/yon_${ad}_${q}.jpg`, Buffer.from(b, 'base64')); } break; }
    if (C.tur !== 'kus') { const n = await page.evaluate(() => window.__yapiHazir?.() ?? true) ? 0 : await hazirla(); if (n) console.log('kare', i, 'bina beklendi', n); }
    const r = await page.evaluate(async ([v, h, al]) => { Y.kareCiz(v, h); return [Y.mt, al ? await Y.al(0.97) : null, Y.odak]; }, [v, hizAt(v), al]); saat.push(+r[0].toFixed(3)); odak.push(r[2]?.map(Math.round));
    if (al) { const b = Buffer.from(r[1], 'base64'); if (foto) fs.writeFileSync(`${IS}/foto${V}/${ad}_${String(i).padStart(4, '0')}.jpg`, b); else if (!ff.stdin.write(b)) await new Promise((ok) => ff.stdin.once('drain', ok)); }
  }
  if (ff) { ff.stdin.end(); await new Promise((ok) => ff.on('close', ok)); }
  if (C.tur !== 'kus') console.log('bitiş kipi', await page.evaluate(() => [S.fp.mode, window.__fpExitWhy]));
  fs.writeFileSync(`${IS}/klip${V}/${ad}.json`, JSON.stringify({ ad, t0: C.t0, saat, odak }));
  console.log(ad, N, 'kare', ((Date.now() - t0) / 1000).toFixed(1) + ' sn', 'maç', saat[0], '→', saat.at(-1));
} catch (e) { kod = 1; console.log('HATA', String(e.stack).slice(0, 900)); } finally { console.log([...new Set(hata)].filter((h) => !/404/.test(h)).slice(0, 6).join('\n')); await br.close(); srv.close(); }
process.exit(kod);
