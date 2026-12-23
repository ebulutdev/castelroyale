// Derleme yerine geçen denetim (proje düz ES modülüdür, paketleme yok): npm run check [dosya…]
//   1) sözdizimi  2) göreli içe aktarmanın dosyası ve içe aktarılan ad var mı  3) tanımsız değişken  4) kullanılmayan içe aktarma (uyarı)
// Dosya verilirse yalnız onlar raporlanır. Hata varsa çıkış kodu 1.
const acorn = require('internal/deps/acorn/acorn/dist/acorn'), walk = require('internal/deps/acorn/acorn-walk/dist/walk');
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), rel = (f) => path.relative(ROOT, f).replace(/\\/g, '/');
const GLOBALS = new Set(`undefined NaN Infinity globalThis arguments Object Array String Number Boolean Symbol BigInt Math JSON Date RegExp Error TypeError RangeError Map Set WeakMap WeakSet WeakRef Promise Proxy Reflect Intl
 Int8Array Uint8Array Uint8ClampedArray Int16Array Uint16Array Int32Array Uint32Array Float32Array Float64Array ArrayBuffer SharedArrayBuffer DataView Atomics parseInt parseFloat isNaN isFinite encodeURIComponent decodeURIComponent escape unescape
 console setTimeout clearTimeout setInterval clearInterval queueMicrotask structuredClone performance fetch URL URLSearchParams TextEncoder TextDecoder AbortController Blob File crypto Response Request Headers
 window document navigator location history localStorage sessionStorage screen self alert confirm prompt matchMedia requestAnimationFrame cancelAnimationFrame requestIdleCallback cancelIdleCallback getComputedStyle innerWidth innerHeight devicePixelRatio
 WebGLTexture AudioBuffer atob btoa EventTarget Image ImageBitmap ImageData createImageBitmap OffscreenCanvas Path2D HTMLElement HTMLCanvasElement HTMLImageElement Element Node Event CustomEvent KeyboardEvent MouseEvent PointerEvent TouchEvent FileReader Worker MessageChannel BroadcastChannel
 AudioContext webkitAudioContext OfflineAudioContext AudioWorkletNode AudioWorkletProcessor registerProcessor sampleRate currentTime Audio WebGLRenderingContext WebGL2RenderingContext WebSocket DecompressionStream CompressionStream ReadableStream FontFace ResizeObserver IntersectionObserver MutationObserver PerformanceObserver DOMParser XMLHttpRequest DOMMatrix DOMRect VideoFrame
 Phaser io postMessage onmessage importScripts addEventListener removeEventListener dispatchEvent
 require module exports process Buffer __dirname __filename global setImmediate clearImmediate`.split(/\s+/));
const files = [];
for (const d of ['client/js', 'server', 'scripts']) (function gather(p) { for (const e of fs.readdirSync(p, { withFileTypes: true })) { const f = path.join(p, e.name); if (e.isDirectory()) { if (!/^(vendor|node_modules)$/.test(e.name)) gather(f); } else if (/\.m?js$/.test(e.name)) files.push(f); } })(path.join(ROOT, d));
const cache = new Map(), errors = [], warns = [];
function parse(f) {
  if (cache.has(f)) return cache.get(f);
  const src = fs.readFileSync(f, 'utf8'), esm = rel(f).startsWith('client/') || f.endsWith('.mjs') || /^\s*(import|export)\s/m.test(src); let r = { esm, src, ast: null, exports: new Set() };
  try { r.ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: esm ? 'module' : 'script', allowReturnOutsideFunction: !esm, allowHashBang: true, locations: true }); } catch (e) { r.error = e.message; }
  if (r.ast) for (const n of r.ast.body) {
    if (n.type === 'ExportDefaultDeclaration') r.exports.add('default');
    if (n.type === 'ExportAllDeclaration') r.star = true;
    if (n.type === 'ExportNamedDeclaration') { for (const s of n.specifiers) r.exports.add(s.exported.name); const d = n.declaration; if (d) (d.declarations ? d.declarations.flatMap((x) => bound(x.id)) : [d.id.name]).forEach((x) => r.exports.add(x)); }
  }
  cache.set(f, r); return r;
}
function bound(p, out = []) { if (!p) return out; if (p.type === 'Identifier') out.push(p.name); else if (p.type === 'ObjectPattern') p.properties.forEach((q) => bound(q.value || q.argument, out)); else if (p.type === 'ArrayPattern') p.elements.forEach((q) => bound(q, out)); else if (p.type === 'AssignmentPattern') bound(p.left, out); else if (p.type === 'RestElement') bound(p.argument, out); return out; }
function check(f) {
  const r = parse(f), n0 = rel(f); if (r.error) { errors.push(`${n0}: sözdizimi: ${r.error}`); return; }
  const at = (n) => `${n0}:${n.loc.start.line}`;
  // Kapsam ağacı: ad, kendi kapsamında ya da üstünde tanımlı mı
  const imported = new Map();
  const isFn = (n) => /Function/.test(n.type), scopeNode = (n) => n === r.ast || isFn(n) || ['BlockStatement', 'ForStatement', 'ForInStatement', 'ForOfStatement', 'CatchClause', 'SwitchStatement', 'ClassExpression', 'ClassDeclaration', 'StaticBlock'].includes(n.type);
  const sc = new Map(), put = (n, names) => { let s = sc.get(n); if (!s) sc.set(n, s = new Set()); names.forEach((x) => s.add(x)); };
  walk.fullAncestor(r.ast, (n, _s, anc) => {
    const up = (fnOnly) => { for (let i = anc.length - 2; i >= 0; i--) if (fnOnly ? isFn(anc[i]) || anc[i] === r.ast : scopeNode(anc[i])) return anc[i]; return r.ast; };
    if (n.type === 'VariableDeclaration') put(up(n.kind === 'var'), n.declarations.flatMap((d) => bound(d.id)));
    if (isFn(n)) { put(n, n.params.flatMap((p) => bound(p))); if (n.id) put(n.type === 'FunctionExpression' ? n : up(false), [n.id.name]); }
    if (/^Class/.test(n.type) && n.id) { put(up(false), [n.id.name]); put(n, [n.id.name]); }
    if (n.type === 'CatchClause') put(n, bound(n.param));
    if (n.type === 'ImportDeclaration') for (const s of n.specifiers) { put(r.ast, [s.local.name]); imported.set(s.local.name, n); }
  });
  const seen = new Set(), used = new Set();
  walk.fullAncestor(r.ast, (n, _s, anc) => {
    if (n.type !== 'Identifier') return;
    for (let i = anc.length - 1; i >= 0; i--) if (sc.get(anc[i])?.has(n.name)) { used.add(n.name); return; }
    const p = anc[anc.length - 2];
    if (GLOBALS.has(n.name) || (p?.type === 'UnaryExpression' && p.operator === 'typeof') || seen.has(n.name)) return;
    seen.add(n.name); errors.push(`${at(n)}: tanımsız ad: ${n.name}`);
  });
  for (const n of r.ast.body) if (n.type === 'ExportNamedDeclaration' && !n.source) n.specifiers.forEach((s) => used.add(s.local.name));
  for (const [k, n] of imported) if (!used.has(k)) warns.push(`${at(n)}: kullanılmayan içe aktarma: ${k}`);
  const need = (n, spec, names) => {
    if (!spec.startsWith('.')) return; const t = path.resolve(path.dirname(f), spec), hit = [t, t + '.js', t + '.json', path.join(t, 'index.js')].find((x) => fs.existsSync(x) && fs.statSync(x).isFile());
    if (!hit) { errors.push(`${at(n)}: dosya yok: ${spec}`); return; }
    if (!names.length || !hit.endsWith('.js')) return; const e = parse(hit); if (e.esm && e.ast && !e.star) for (const x of names) if (!e.exports.has(x)) errors.push(`${at(n)}: ${spec} dosyasında "${x}" yok`);
  };
  walk.full(r.ast, (n) => {
    if (n.type === 'ImportDeclaration') need(n, n.source.value, n.specifiers.filter((s) => s.type !== 'ImportNamespaceSpecifier').map((s) => s.type === 'ImportDefaultSpecifier' ? 'default' : s.imported.name));
    if (/^Export/.test(n.type) && n.source) need(n, n.source.value, (n.specifiers || []).map((s) => s.local.name));
    if (n.type === 'ImportExpression' && n.source.type === 'Literal') need(n, n.source.value, []);
    // Adıyla yüklenen dosyalar: jobs.js → compute('./x_data.js') ve fp/index.js'in modül listeleri
    const lazy = (v) => { if (!fs.existsSync(path.resolve(ROOT, 'client/js/fp', v))) errors.push(`${at(n)}: dosya yok: ${v}`); };
    if (n.type === 'CallExpression' && n.callee.name === 'compute' && n.arguments[0]?.type === 'Literal') lazy(n.arguments[0].value);
    if (n0 === 'client/js/fp/index.js' && n.type === 'VariableDeclarator' && /^(BEFORE|AFTER)_RENDER$/.test(n.id.name)) n.init.elements.forEach((e) => lazy(`./${e.value}.js`));
    if (n.type === 'CallExpression' && n.callee.name === 'require' && n.arguments[0]?.type === 'Literal') need(n, n.arguments[0].value, []);
  });
}
const only = process.argv.slice(2).map((f) => path.resolve(f)); (only.length ? files.filter((f) => only.includes(f)) : files).forEach(check);
warns.forEach((w) => console.log('uyarı ', w)); errors.forEach((e) => console.log('HATA  ', e));
console.log(`${only.length || files.length} dosya, ${errors.length} hata, ${warns.length} uyarı`); process.exitCode = errors.length ? 1 : 0;
