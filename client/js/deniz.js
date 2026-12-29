// Açık deniz: karoların bittiği yer. Kıyıdaki suyla aynı işlevle (su.js) boyanır, dünyaya çakılıdır: kamera kayınca ya da yakınlaşınca
// dalga yerinde kalır. Bu dosya sahnedeki yerini, ne zaman çizileceğini ve ayrıntı kademesini bilir.
import { store } from './store.js';
import { suAl, gecis, M_X } from './su.js';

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
    // Uzak bakış payı: sayfa pikseli 0,05 m'den küçükken 0 (yakın su değişmez), 0,13 m'de 1. Küçük haritada bütün kıta daha yakından
    // görünür: orada en uzak bakışa oranla ölçülür.
    const zoom = Math.max(0.015, S.cameras.main.zoom), metre = 1 / (zoom * M_X);
    const uzak = Math.max(gecis(0.05, 0.13, metre), gecis(0.05, 0.07, metre) * (1 - gecis(1.05, 1.9, zoom / (S.fitZoom || zoom))));
    this.su.guncelle(t, gece, metre / dpr, tier === 'min' || tier === 'eco' ? 0 : 1, uzak);
  }
}
