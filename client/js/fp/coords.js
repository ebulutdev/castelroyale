// Komutan gözü sahnesinin koordinatları (metre; X = ekranda sağ, Y = yukarı, Z = ekranda aşağı).
// Sunucu mantıksal birimi (wx, wy) ile ızgara hücresi (gx, gy) aynı yere düşer: 1 hücre = 1 metre.
export const LX = 13.5765;   // 1 m = kaç mantıksal birim (yatay)
export const LY = 9.6;       // 1 m = kaç mantıksal birim (dikey; izometrik basıklık)
const R2 = Math.SQRT1_2;

export const lx2x = (lx) => lx / LX;
export const ly2z = (ly) => ly / LY;
export const x2lx = (x) => x * LX;
export const z2ly = (z) => z * LY;

/** Izgara (gx, gy) -> sahne (x, z) */
export const grid2x = (gx, gy) => (gx - gy) * R2;
export const grid2z = (gx, gy) => (gx + gy) * R2;

/** Sunucunun birim yönü (fx, fy) -> yaw. yaw = 0 iken -Z'ye (ekranda yukarı) bakılır, + yaw sola döner (three.js kuralı). */
export function yawFromFacing(fx, fy) {
  return Math.atan2(-fx / LX, -fy / LY);
}

/** yaw -> yerdeki birim yön { x, z } */
export const dirFromYaw = (yaw) => ({ x: -Math.sin(yaw), z: -Math.cos(yaw) });

/** yaw -> sunucunun beklediği mantıksal yön (birim uzunlukta) */
export function facingFromYaw(yaw) {
  const fx = -Math.sin(yaw) * LX, fy = -Math.cos(yaw) * LY;
  const d = Math.hypot(fx, fy) || 1;
  return { fx: fx / d, fy: fy / d };
}

/** İki açı arasındaki en kısa fark (-PI..PI) */
export function angDiff(a, b) {
  const d = (a - b) % (Math.PI * 2);
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
}
