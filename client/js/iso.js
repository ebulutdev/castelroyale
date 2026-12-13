// İzdüşüm: ızgara (gx, gy) + yükseklik z (piksel) -> dünya pikseli.
// Dikey ölçek Blender kamerasının açısına bağlıdır (manifest.proj.th2; 45°'de ≈33.9).
export let TW2 = 48;
export let TH2 = 24;

export function setProj(p) {
  if (!p) return;
  TW2 = p.tw2;
  TH2 = p.th2;
}

export function iso(gx, gy, z = 0) {
  return { x: (gx - gy) * TW2, y: (gx + gy) * TH2 - z };
}
