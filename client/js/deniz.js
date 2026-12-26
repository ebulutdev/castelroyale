// Açık deniz: karoların bittiği yer. Kıyıdaki suyla aynı işlevle (su.js) boyanır, dünyaya çakılıdır: kamera kayınca ya da yakınlaşınca
// dalga yerinde kalır. Bu dosya sahnedeki yerini, ne zaman çizileceğini ve ayrıntı kademesini bilir.
import { store } from './store.js';
import { suAl, M_X } from './su.js';

export class Deniz {
  constructor(scene) {
    this.scene = scene;
    this.su = suAl(scene.renderer);
    const g = this.nesne = scene.add.graphics().setDepth(-100);
    if (!this.su) { g.fillStyle(0x0d3547, 1).fillRect(-1e5, -1e5, 3e5, 3e5); return; }     // zayıf ekran kartı: düz renk
    g.renderWebGL = (renderer, src, camera) => { camera.addToRenderList(src); this.su.ciz(camera); };
  }

  /** Her kare: saat (sn), gece payı 0..1, karoların arasından deniz görünüyor mu */
  guncelle(t, gece, gorunur) {
    if (this.nesne.visible !== gorunur) this.nesne.setVisible(gorunur);
    if (!this.su) return;
    const S = this.scene, dpr = (S.game?.canvas?.width && S.scale?.width) ? S.game.canvas.width / S.scale.width : 1, tier = S.power?.tier;
    this.su.haritaAl(store.mapId);
    this.su.guncelle(t, gece, 1 / (Math.max(0.015, S.cameras.main.zoom) * dpr * M_X), tier === 'min' || tier === 'eco' ? 0 : 1);
  }
}
