const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const zlib = require('zlib');
const express = require('express');
const { sikistir } = require('../sikistir');

const iste = (port, yol, headers = {}) => new Promise((ok, hata) => {
  http.get({ port, path: yol, headers }, (r) => { const p = []; r.on('data', (d) => p.push(d)); r.on('end', () => ok({ kod: r.statusCode, b: r.headers, govde: Buffer.concat(p) })); }).on('error', hata);
});

test('metin dosyaları sıkışık gider, içerik aynı kalır, değişmeyen dosya 304 alır', async (t) => {
  const ust = fs.mkdtempSync(path.join(os.tmpdir(), 'sikistir-')), kok = path.join(ust, 'client');
  fs.mkdirSync(kok);
  const metin = 'export const ı = "kule";\n'.repeat(400);
  fs.writeFileSync(path.join(kok, 'a.js'), metin);
  fs.writeFileSync(path.join(kok, 'index.html'), `<p>${metin}</p>`);
  fs.writeFileSync(path.join(kok, 'az.js'), '1');
  fs.writeFileSync(path.join(kok, 'r.webp'), Buffer.alloc(5000));
  fs.writeFileSync(path.join(ust, 'gizli.js'), metin);
  const app = express();
  app.use(sikistir(kok));
  app.use(express.static(kok));
  const s = app.listen(0);
  t.after(() => { s.close(); fs.rmSync(ust, { recursive: true, force: true }); });
  await new Promise((r) => s.once('listening', r));
  const { port } = s.address(), KABUL = { 'accept-encoding': 'gzip, deflate, br' };

  const b = await iste(port, '/a.js?v=2', KABUL);
  assert.equal(b.b['content-encoding'], 'br');
  assert.match(b.b['content-type'], /javascript/);
  assert.equal(zlib.brotliDecompressSync(b.govde).toString(), metin);
  assert.ok(b.govde.length < metin.length / 5);
  assert.equal((await iste(port, '/a.js', { ...KABUL, 'if-none-match': b.b.etag })).kod, 304);

  const g = await iste(port, '/', { 'accept-encoding': 'gzip' });
  assert.equal(g.b['content-encoding'], 'gzip');
  assert.ok(zlib.gunzipSync(g.govde).toString().startsWith('<p>'));

  for (const [yol, bas] of [['/a.js', {}], ['/az.js', KABUL], ['/r.webp', KABUL], ['/a.js', { ...KABUL, range: 'bytes=0-9' }]]) assert.equal((await iste(port, yol, bas)).b['content-encoding'], undefined, yol);
  assert.equal((await iste(port, '/yok.js', KABUL)).kod, 404);
  assert.notEqual((await iste(port, '/..%2fgizli.js', KABUL)).kod, 200);

  const yeni = metin + '// yeni';
  fs.writeFileSync(path.join(kok, 'a.js'), yeni);
  assert.equal(zlib.brotliDecompressSync((await iste(port, '/a.js', KABUL)).govde).toString(), yeni);
});

test('aynı dosya farklı harflerle istenince bir kez sıkıştırılır', async (t) => {
  const kok = fs.mkdtempSync(path.join(os.tmpdir(), 'sikistir-'));
  fs.writeFileSync(path.join(kok, 'a.js'), 'let a = 1;\n'.repeat(400));
  t.after(() => fs.rmSync(kok, { recursive: true, force: true }));
  if (!fs.existsSync(path.join(kok, 'A.js'))) return t.skip('dosya sistemi harf ayırıyor');
  const oku = t.mock.method(fs.promises, 'readFile');
  const app = express();
  app.use(sikistir(kok));
  const s = app.listen(0);
  t.after(() => s.close());
  await new Promise((r) => s.once('listening', r));
  for (const yol of ['/a.js', '/A.js', '/a.JS']) await iste(s.address().port, yol, { 'accept-encoding': 'br' });
  assert.equal((await iste(s.address().port, '/A.js', { 'accept-encoding': 'br' })).b['content-encoding'], 'br');
  assert.equal(oku.mock.callCount(), 1);
});
