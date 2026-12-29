// Komutan gözü — kamera. Oyuncunun konumu/bakışı (fp.p) ile sarsıntı, tepme ve salınımı (fp.cam) TEK yerde birleştirir.
// Bakış gecikmesizdir: fp.p.yaw/pitch olduğu gibi yazılır, yumuşatılmaz.
//   eyePose(ctx, out) → bu karenin göz pozu { x, y, z, yaw, pitch, roll, fov }; dive.js inişin sonunda buraya birleşir.
//   writePose(camera, pose, near, far) → pozu kameraya yazar.
import { fp, MODE } from './state.js';
import { clamp } from './mathpool.js';

export const FOV = 72;              // dikey, derece
export const NEAR = 0.06, FAR = 400;
const LOOK_MAX = 1.5;               // tepme bakışı tepe noktasının ötesine çevirmesin
const CLEAR = 0.45;                 // kamera ile zemin arasında kalan en az pay

const pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: FOV };

export function eyePose(ctx, out) {
  const p = fp.p, c = fp.cam, sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
  const side = c.bobX + c.shakeX;               // bakışın sağına
  out.x = p.x + c.kayX + cy * side + sy * c.shakeZ;
  out.z = p.z + c.kayZ - sy * side + cy * c.shakeZ;
  out.y = p.y + p.eye - c.egil + c.bobY + c.shakeY;
  if (ctx.ground) out.y = Math.max(out.y, ctx.ground.height(out.x, out.z) + CLEAR);
  out.yaw = p.yaw + c.kickYaw;
  out.pitch = clamp(p.pitch + c.kickPitch, -LOOK_MAX, LOOK_MAX);
  out.roll = c.bobRoll + c.shakeRoll;
  out.fov = FOV + c.fovAdd;
  return out;
}

export function writePose(cam, o, near = NEAR, far = FAR) {
  cam.position.set(o.x, o.y, o.z);
  cam.rotation.set(o.pitch, o.yaw, o.roll);     // sıra YXZ (renderer.js)
  if (Math.abs(cam.fov - o.fov) > 0.001 || cam.near !== near || cam.far !== far) {
    cam.fov = o.fov; cam.near = near; cam.far = far;
    cam.updateProjectionMatrix();
  }
}

export default {
  name: 'camera',
  update(ctx) {
    if (fp.mode === MODE.FPS) writePose(ctx.camera, eyePose(ctx, pose));   // dalışta kamerayı dive.js yazar
  },
};
