// Birinci şahıstan ANLIK çıkış: tek eşzamanlı çağrı, tek kare. await, setTimeout ve tween yoktur (SOZLESME.md §1.2).
// Çağıran yalnız index.js → exitFp(sebep). Beklediği ek alanlar: ctx.modules (yüklenen modüller, kare sırasında).
import { fp, MODE, emit } from './state.js';
import { x2lx, z2ly, lx2x, ly2z, facingFromYaw } from './coords.js';

/** RTS arayüzünü gizleyen sınıf (#app üstünde); girişte index.js ekler */
export const FP_CLASS = 'mode-fp';

const APART_M = 3;        // aynı girdide bundan fazla sapma: tahmin sunucudan kopmuş (net.js'in yol üstünde hoş gördüğü gerilikten büyük)
const BEHIND_SEC = 1.2;   // sunucu dörtnalda en çok bu kadar geride kalabilir; fazlası takılan hat değil kopan hattır

/** Bir parça hata verse de çıkış yarıda kalmaz: oyuncu her durumda kuşbakışına döner */
function safe(what, fn) {
  try { fn(); } catch (e) { console.error(`[fp] çıkış: ${what}`, e); }
}

/**
 * Komutanın bırakıldığı yer ve yön (mantıksal). Oyuncunun gördüğü, yani tahmin edilen konumdur; sunucu bunun birkaç yüz ms
 * gerisindedir. Öldüyse öldüğü yer. Tahmin sunucudan kopmuşsa sunucununki geçerlidir; kopma, geride kalınan yolla değil aynı
 * girdideki sapmayla ölçülür: dörtnalda yalnız ağ gecikmesi 5 m'yi aşan bir gerilik bırakır.
 * Dalış sürerken null: fp.p henüz geçerli olmayabilir, sahne komutanı kendi kayıtlarından bulur.
 */
function leftAt(ctx, store, mode) {
  if (mode !== MODE.FPS) return null;
  const u = store.units.find((v) => v.id === fp.heroId);
  const at = { id: fp.heroId, x: x2lx(fp.p.x), y: z2ly(fp.p.z), ...facingFromYaw(fp.p.yaw), left: 0 };
  if (!u) return at;
  at.left = Math.hypot(fp.p.x - lx2x(u.x), fp.p.z - ly2z(u.y));     // sunucunun tamamlayacağı yol, m
  const c = fp.cfg, v = (c?.speed || 7.7) * (store.timeScale || 1), net = ctx.modules?.find((m) => m.name === 'net')?.stats;
  if (net?.err > APART_M || at.left > v * (c?.runMult || 1.5) * BEHIND_SEC) { at.x = u.x; at.y = u.y; at.left = 0; }
  else at.walkMs = at.left / v * 1000 + (net?.rtt || 0) + 200;
  return at;
}

/** Komutanı sunucuda bırak; kalan kısa yolu olağan yürüyüş emriyle tamamlasın */
function release(s, at) {
  if (!s?.connected) return;           // kopukken yollanan, yeniden bağlanınca bayat emir olurdu; sunucu kopunca kendi bırakır
  s.emit('continent:possess', { on: false }, () => {});
  if (at?.left > 0.12) s.emit('continent:commandUnits', { unitIds: [at.id], wx: at.x, wy: at.y, fx: at.fx, fy: at.fy, forceMove: true }, () => {});
}

/** @returns {boolean} gerçekten çıkıldıysa true (zaten kuşbakışındaysa false) */
export function performExit(ctx, sebep = '') {
  if (fp.mode === MODE.RTS) return false;
  const t0 = performance.now();
  const old = fp.mode, store = ctx.store;
  fp.mode = MODE.RTS;
  fp.modeAt = t0;
  fp.in.active = false;
  fp.hitStop = 0;
  store._escConsumedAt = t0;   // bu ESC sefer menüsünü açmasın (lobbyUi.js)

  const at = leftAt(ctx, store, old);
  safe('possess', () => release(ctx.socket, at));
  if (document.pointerLockElement) document.exitPointerLock();
  // Giriş hazırlığı yarıda kesildiyse sıradaki modüller hiç girmemiştir: yalnız girenler çıkar
  const mods = ctx.modules || [], n = Math.min(mods.length, ctx.entered ?? mods.length);
  for (let i = 0; i < n; i++) if (mods[i].exit) safe(mods[i].name, () => mods[i].exit(ctx));

  if (ctx.hudRoot) ctx.hudRoot.style.display = 'none';
  if (ctx.canvas) ctx.canvas.style.display = 'none';
  safe('fpWake', () => {
    store.scene.fpWake(at || {});
    // Sunucu kalan yolu yürüyene kadar komutan bırakıldığı yerde durur (fpbridge.js en az 1 sn tutar)
    const hold = at && store.scene.unitSprites.get(at.id)?.fpHold;
    if (hold && at.walkMs) hold.until = Math.max(hold.until, t0 + at.walkMs);
  });
  document.getElementById('app')?.classList.remove(FP_CLASS);

  emit('mode', MODE.RTS, old);
  window.__fpExitMs = performance.now() - t0;
  window.__fpExitWhy = sebep;
  return true;
}
