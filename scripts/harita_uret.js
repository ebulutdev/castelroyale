#!/usr/bin/env node
// Havuzdaki haritaları (server/map_pool.json) baştan sona üretir:
//   node scripts/harita_uret.js m8b [m8c …] [--resimsiz] [--taslak] [--gecesiz] [--devam]
//   --resimsiz  yalnız geometri, engel ızgarası, denetim ve komutan gözü dosyaları (kuşbakışı resmi yok)
//   --taslak    kuşbakışı yarı çözünürlükte (-Quality draft): oyunda hızlı deneme      --gecesiz  gece resimleri yok, oyun gündüzü karartır
//   --devam     aynı seed'le bitmiş ve dosyaları yerinde olan adımlar atlanır; yarım kalan çizim kaldığı mevsimden sürer
// Ağır çıktılar git dışındaki MAP_ASSETS_DIR klasörüne (server/map_pool.js), engel ızgarası server/ içine yazılır.
// Bir adım düşerse o harita bırakılır, sıradakine geçilir. Blender hep tek kopya çalışır.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { KOK, VARLIK, MEVSIMLER, LISTE, engelYolu, dolu, eksikler } = require('../server/map_pool');

const PROJE = path.join(__dirname, '..'), GUNLUK = path.join(KOK, 'uretim');
const bayrak = (b) => process.argv.includes(`--${b}`);
const ids = process.argv.slice(2).filter((a) => !a.startsWith('--')), kalite = bayrak('taslak') ? 'draft' : 'final';

function blenderBul() {
  if (process.env.BLENDER) return process.env.BLENDER;
  const k = 'C:/Program Files/Blender Foundation';
  const v = fs.existsSync(k) ? fs.readdirSync(k).sort((a, b) => b.localeCompare(a, 'en', { numeric: true })).map((d) => `${k}/${d}/blender.exe`).find((p) => fs.existsSync(p)) : null;
  return v || 'blender';
}

/** Süreci çalıştırır; bütün çıktı günlüğe, ekrana yalnız hangi resmin çizildiği */
function calistir(cmd, args, gunluk) {
  return new Promise((bitti) => {
    const w = fs.createWriteStream(gunluk), p = spawn(cmd, args, { cwd: PROJE, env: { ...process.env, MAP_ASSETS_DIR: KOK, PYTHONIOENCODING: 'utf-8' } });
    let kuyruk = '';
    const al = (b) => { w.write(b); kuyruk += b; const s = kuyruk.split(/\r?\n/); kuyruk = s.pop(); for (const l of s) { const m = /^\[RUN\].*--only=(\w+)/.exec(l); if (m) console.log(`      çiziliyor: ${m[1]}`); } };
    p.stdout.setEncoding('utf8').on('data', al); p.stderr.setEncoding('utf8').on('data', al);
    const son = (kod) => w.end(() => bitti(kod));
    p.on('error', (e) => { w.write(String(e)); son(-1); }); p.on('close', son);
  });
}

/** Adımın bıraktığı dosyalardan eksik, boş ya da (taze istenirse) bu çalışmada yazılmamış olanlar */
const kusurlu = (dosyalar, t0 = 0) => dosyalar.filter((p) => !dolu(p) || fs.statSync(p).mtimeMs < t0 - 2000).map((p) => path.basename(p));

function adimlar(m) {
  const fp = (f) => path.join(VARLIK, 'fp', f), deneme = `--trial=${KOK}`, blender = blenderBul();
  const bl = (betik, ...ek) => [blender, ['-b', '--python-exit-code', '1', '-P', betik, '--', ...ek, `--layout=${m.id}`, deneme]];
  const ps = (...ek) => ['powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'art/run_ultra_render.ps1', '-Targets', 'continent', '-Quality', kalite, '-Layout', m.id, '-Trial', KOK, ...(bayrak('devam') ? [] : ['-Force']), ...ek]];
  const resim = (bolum) => () => {
    const yok = eksikler(m).filter((y) => /^continent_|resmi$|^meta/.test(y));
    let meta = {}; try { meta = JSON.parse(fs.readFileSync(path.join(VARLIK, `continent_${m.id}`, 'meta.json'), 'utf8')); } catch { /* eksikler() zaten yazdı */ }
    return [...yok, ...MEVSIMLER.filter((s) => !meta[bolum]?.[s]).map((s) => `${bolum}.${s}`)];
  };
  const engel = engelYolu(m), ham = path.join(KOK, path.basename(engel));
  return [
    { ad: 'geo', is: [process.execPath, ['scripts/dump_continent_geo.js', '--map', m.id]], cikti: [path.join(PROJE, 'art', '_tmp', `continent_geo_${m.id}.json`)] },
    // Izgara önce deneme klasörüne çizilir, sonra sunucuya kopyalanır: taslak resim sunucunun tam çözünürlüklü ızgarasını ezemez
    { ad: 'dag', is: bl('art/build_assets.py', 'continent', '--nav-only'), cikti: [ham], sonra: () => fs.copyFileSync(ham, engel), kalan: [engel] },
    { ad: 'denetim', denetim: true },
    { ad: 'goz', is: bl('art/fp/export_map.py'), cikti: [`map_${m.id}.kfp`, ...MEVSIMLER.flatMap((s) => [`map_${m.id}_${s}.kfp`, `map_${m.id}_${s}.webp`])].map(fp) },
    { ad: 'esya', is: [process.execPath, ['scripts/place_props.js', `--map=${m.id}`]], cikti: [fp(`set_${m.id}.json`)] },
    { ad: 'bitki', is: [process.execPath, ['scripts/bitki.mjs', m.id]], cikti: [fp(`bitki_${m.id}.json`)] },
    ...(bayrak('resimsiz') ? [] : [{ ad: 'gunduz', is: ps(), denet: resim('seasons'), kalite }, ...(bayrak('gecesiz') ? [] : [{ ad: 'gece', is: ps('-Night'), denet: resim('nights'), kalite }])]),
  ];
}

async function uret(m) {
  const kayitYolu = path.join(GUNLUK, `${m.id}.json`), kimlik = `${m.seed}:${m.players}:${m.stil}`;
  let kayit = {}; try { kayit = JSON.parse(fs.readFileSync(kayitYolu, 'utf8')); } catch { /* ilk üretim */ }
  if (kayit.kimlik !== kimlik) kayit = { kimlik, biten: {} };
  let atla = bayrak('devam');                 // ilk koşan adımdan sonra hiçbiri atlanmaz: sonraki adımlar onun çıktısını okur
  const yaz = (ad, sn, not) => console.log(`${m.id} ${ad.padEnd(8)} ${sn === null ? '   -   ' : `${String(Math.round(sn)).padStart(4)} sn`}  ${not}`);
  const liste = adimlar(m), kaydet = () => fs.writeFileSync(kayitYolu, JSON.stringify(kayit));
  for (const a of liste) {
    if (a.denetim) {
      const { denetle } = require('./harita_denetle'), t = Date.now(), d = denetle(m);
      yaz(a.ad, (Date.now() - t) / 1000, d.hatalar.length ? `HATA: ${d.hatalar.join('; ')}` : 'tamam');
      if (d.hatalar.length) return false;
      continue;
    }
    const denet = (t0) => (a.denet ? a.denet() : kusurlu(t0 ? a.cikti : a.kalan || a.cikti, t0)), imza = a.kalite || 'tamam';
    if (atla && kayit.biten[a.ad] === imza && !denet(0).length) { yaz(a.ad, null, 'atlandı (bitmiş)'); continue; }
    if (!a.kalite) atla = false;
    // Yarıda kalırsa --devam bu adımı ve ardındakileri bitmiş saymasın
    for (const b of [...liste.slice(liste.indexOf(a)).map((x) => x.ad), ...(a.kalite ? [] : ['gunduz', 'gece'])]) delete kayit.biten[b];
    kaydet();
    const t0 = Date.now(), gunluk = path.join(GUNLUK, `${m.id}_${a.ad}.log`), kod = await calistir(...a.is, gunluk), log = fs.readFileSync(gunluk, 'utf8');
    // Blender betik çökse de 0 döndürebilir, bazen de hiçbir şey yazmadan biter: çıkış kodu, günlük ve dosyalar ayrı ayrı bakılır
    const neden = kod !== 0 ? `çıkış kodu ${kod}` : /Traceback \(most recent call last\)/.test(log) ? 'günlükte Traceback' : denet(t0).slice(0, 4).join(', ');
    if (neden) {
      yaz(a.ad, (Date.now() - t0) / 1000, `HATA: ${neden}`);
      for (const l of log.split(/\r?\n/).filter((x) => /error|hata|exception|traceback/i.test(x)).slice(-5)) console.log(`      ${l.slice(0, 200)}`);
      console.log(`      günlük: ${gunluk}`);
      return false;
    }
    a.sonra?.();
    kayit.biten[a.ad] = imza; kaydet();
    yaz(a.ad, (Date.now() - t0) / 1000, 'tamam');
  }
  const yok = eksikler(m);
  console.log(yok.length ? `${m.id} havuza girmez: ${yok.length} dosya eksik (ilki: ${yok[0]})` : `${m.id} HAZIR: sunucu yeniden başlayınca havuza girer (${bayrak('resimsiz') ? 'eldeki resimler' : kalite === 'draft' ? 'taslak resim' : 'tam kalite'})`);
  return true;
}

(async () => {
  const yok = ids.filter((id) => !LISTE.some((m) => m.id === id));
  if (!ids.length || yok.length) { console.error(ids.length ? `map_pool.json içinde yok: ${yok}` : `kullanım: node scripts/harita_uret.js <${LISTE.map((m) => m.id).join('|')}> [--resimsiz] [--taslak] [--gecesiz] [--devam]`); process.exit(1); }
  fs.mkdirSync(GUNLUK, { recursive: true });
  let hata = 0;
  for (const id of ids) if (!await uret(LISTE.find((m) => m.id === id))) hata++;
  process.exit(hata ? 1 : 0);
})();
