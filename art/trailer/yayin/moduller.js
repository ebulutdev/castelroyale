// client/js/fp modüllerinin yayın karşılıkları (oyuncunun yerine kaydedilmiş komutan sürer). oynat.mjs yolu araya girip verir.
const BAS = `import { fp, MODE, emit } from './state.js'; import { LX, LY, lx2x, ly2z, yawFromFacing, angDiff } from './coords.js'; import { store } from '../store.js';\n`;
const bos = (ad) => `export default { name: '${ad}' };`;
export const goz = {
  guard: () => bos('guard'), hud: () => bos('hud'), dive: () => 'export default null;',
  // Girdi: komutanın kayıttaki yerine yürü, vuruşlarını kaydın gösterdiği anda yap, baktığı yere yumuşak dön
  input: () => BAS + `
export let aimLost = false; export function pressSkill() {}
let vy = 0, vp = 0;
export default { name: 'input', enter() { vy = vp = 0; }, update() {
  const i = fp.in, p = fp.p, h = Y.hedef; i.active = fp.mode === MODE.FPS; if (!h) return;
  const dx = h.x - p.x, dz = h.z - p.z, d = Math.hypot(dx, dz), sy = Math.sin(p.yaw), cy = Math.cos(p.yaw), k = Math.min(1, d / 0.35);
  i.fwd = d > 0.06 ? (-dx * sy - dz * cy) / d * k : 0; i.right = d > 0.06 ? (dx * cy - dz * sy) / d * k : 0; i.run = d > 0.5;
  const w = 7, dt = Math.min(fp.dt, 0.05), ey = angDiff(h.yaw, p.yaw), ep = h.pitch - p.pitch;      // kritik sönümlü yay
  vy += (ey * w * w - 2 * w * vy) * dt; vp += (ep * w * w - 2 * w * vp) * dt; p.yaw += vy * dt; p.pitch += vp * dt; i.yawRate = vy; i.pitchRate = vp;
  i.attackEdge = !!Y.vur; Y.vur = 0; i.attack = false; i.block = !!Y.kalkan; i.blockEdge = false; i.skill = Y.yetenek || ''; Y.yetenek = ''; i.aimHeld = fp.now < (Y.nisan || 0);
} };`,
  net: () => BAS + `export default { name: 'net', update(ctx) { const h = Y.hedef; if (!h) return; const ex = h.x - fp.p.x, ez = h.z - fp.p.z, d = Math.hypot(ex, ez);
  if (d > 6) ctx.motion.reconcile(ex, ez, true); else if (d > 0.02) { const k = 1 - Math.exp(-3.2 * fp.dt); fp.p.x; ctx.motion.reconcile(ex * k, ez * k, false); } } };`,
};
// Serbest kamera: fp.p kameranın kendisidir; komutanın gövdesi de çizilir
export const sine = {
  guard: goz.guard, hud: goz.hud, dive: goz.dive, net: () => bos('net'), combat: () => bos('combat'), skills: () => bos('skills'), viewmodel: () => bos('viewmodel'), 
  input: () => BAS + `export let aimLost = false; export function pressSkill() {}
export default { name: 'input', update(ctx) { fp.in.active = true; } };`,
  motion: () => BAS + `const motion = { name: 'motion', stride: 0, gait: 0, accel: 0, lean: 0, slope: 0, guide: 0, init(ctx) { ctx.motion = motion; }, reconcile() {}, rockTop() { return -Infinity; },
  update(ctx) { const k = Y.kamera; if (!k) return; const p = fp.p; p.x = k.x; p.z = k.z; p.y = ctx.ground ? ctx.ground.height(k.x, k.z) : 0; p.eye = k.y; p.yaw = k.yaw; p.pitch = k.pitch; p.speed = 0; } };
export default motion;`,
};
