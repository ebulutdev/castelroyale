// Sayfaya oyundan önce girer: saat, zamanlayıcı ve rAF tek kuyrukta; Y.don() sonrası yalnız Y.adim(ms) ile ilerler.
(() => {
  const st0 = setTimeout.bind(window), now0 = performance.now.bind(performance), raf0 = requestAnimationFrame.bind(window), ara0 = setInterval.bind(window), D0 = Date.now(), n0 = now0();
  const Y = window.Y = { donuk: false, t: 0, raf: new Map(), zam: new Map(), n: 1, bekle: st0, gercek: now0 };
  const now = () => (Y.donuk ? Y.t : now0());
  performance.now = now; Date.now = () => Math.round(D0 + now() - n0);
  window.requestAnimationFrame = (f) => { Y.raf.set(++Y.n, f); return Y.n; };
  window.cancelAnimationFrame = (i) => Y.raf.delete(i);
  const kur = (f, ms, tek, a) => { if (typeof f !== 'function') return 0; const id = ++Y.n; ms = Math.max(tek ? 0 : 1, +ms || 0); Y.zam.set(id, { f, at: now() + ms, ms, tek, a }); return id; };
  window.setTimeout = (f, ms, ...a) => kur(f, ms, true, a); window.setInterval = (f, ms, ...a) => kur(f, ms, false, a);
  window.clearTimeout = window.clearInterval = (i) => { Y.zam.delete(i); };
  const zamanlar = () => { const t = now(); for (const [id, z] of [...Y.zam].sort((a, b) => a[1].at - b[1].at)) { if (z.at > t || !Y.zam.has(id)) continue; if (z.tek) Y.zam.delete(id); else z.at = Math.max(z.at + z.ms, t); try { z.f(...z.a); } catch (e) { console.error(e); } } };
  const cizim = (t) => { const l = [...Y.raf.values()]; Y.raf.clear(); for (const f of l) try { f(t); } catch (e) { console.error(e); } };
  ara0(() => { if (!Y.donuk) zamanlar(); }, 4);
  (function dongu() { raf0(() => { if (!Y.donuk) cizim(now()); dongu(); }); })();
  Y.don = () => { Y.t = now0(); Y.donuk = true; let a = 20261226; Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  Y.adim = (ms) => { Y.t += ms; zamanlar(); cizim(Y.t); };

  // Sahte sunucu bağlantısı
  const S = Y.soket = { d: {}, connected: true, id: 'yayin', io: { engine: { close() {} }, on() {} },
    on(e, f) { (S.d[e] ||= []).push(f); if (e === 'connect') setTimeout(f, 0); return S; }, off(e, f) { S.d[e] = (S.d[e] || []).filter((x) => x !== f); return S; }, once(e, f) { return S.on(e, f); },
    emit(e, p, ack) { if (typeof p === 'function') { ack = p; p = null; } if (typeof ack !== 'function') return S; let r = { ok: true };
      if (e === 'auth') r = { ok: true, reconnected: true, profile: { token: 'x', nickname: 'Yayin', trophies: 0, league: 1 }, ...Y.init };
      else if (e === 'continent:possess') r = { ok: true, stamina: 100, ...(Y.komutan?.() || {}) };
      else if (e === 'continent:heroAttack') r = { ok: true, step: p.step, hits: Y.vurus?.() || [] };
      setTimeout(() => ack(r), 0); return S; },
    ver(e, p) { for (const f of S.d[e] || []) f(p); } };
  S.volatile = S; window.io = () => S;
  try { localStorage.setItem('kule_gfx_profile', 'high'); localStorage.setItem('ki_audio_muted', '1'); } catch {}
})();
