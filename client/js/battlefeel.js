// Vuruş hissi: yalnız ağır vuruşlar (hücum, komutan) kısa bir donma + beyaz parlama alır; ağır ölümde ceset savrulur.
// Kalabalık savaşta ekran titremesin diye hepsi seyrekleştirilmiştir. Oyun mantığına dokunmaz.
const FREEZE_MS = 70;
const FLASH_MS = 80;
const MAX_PER_SEC = 8;
const KNOCK_PX = 34;
const KNOCK_SEC = 0.28;
const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
let winT = 0, winN = 0, shakeAt = 0;

/** ev: { a: saldıran, v: kurban } — ikisi de ekrandaki birim kayıtlarıysa uygulanır */
export function heavyHit(scene, ev) {
  if (scene.cameras.main.zoom < 0.2) return;
  const now = scene.time.now;
  if (now - winT > 1000) { winT = now; winN = 0; }
  if (++winN > MAX_PER_SEC) return;
  const atk = scene.unitSprites.get(ev.a), vic = scene.unitSprites.get(ev.v);
  if (atk) atk.freezeUntil = now + FREEZE_MS;
  if (vic) {
    vic.freezeUntil = now + FREEZE_MS;
    if (!calm && vic.spr.visible) {
      vic.flashUntil = now + FLASH_MS;
      vic.spr.setTintFill(0xffffff);
    }
  }
  if (!calm && atk?.heroic && now - shakeAt > 700) { shakeAt = now; scene.cameras.main.shake(70, 0.0011); }
}

/** Her karede birim başına: parlamayı bitirir; true = birim bu karede donuk */
export function tickUnitFeel(scene, u, now) {
  if (u.flashUntil && now >= u.flashUntil) {
    u.flashUntil = 0;
    u.spr.clearTint();
    if (u.ownerId !== 'wild') scene._applyTeamShader(u.spr, u.ownerId);
  }
  return now < (u.freezeUntil || 0);
}

export function knockCorpse(cp, ev) {
  if (calm || !(ev.kx || ev.ky)) { cp.kx = cp.ky = 0; return; }     // beden havuzdan gelir: eskisinin savrulması kalmasın
  cp.kx = (ev.kx || 0) * KNOCK_PX; cp.ky = (ev.ky || 0) * KNOCK_PX * 0.82;
  cp.x0 = cp.spr.x; cp.y0 = cp.spr.y;
}

export function tickCorpse(cp) {
  if (!(cp.kx || cp.ky) || cp.t > KNOCK_SEC + 0.1) return;
  const p = Math.min(1, cp.t / KNOCK_SEC), e = 1 - (1 - p) * (1 - p);
  cp.spr.setPosition(cp.x0 + cp.kx * e, cp.y0 + cp.ky * e - Math.sin(p * Math.PI) * 8);
}
