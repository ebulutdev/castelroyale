// Deniz: ekranı kaplayan döşeme, dünyaya çakılı. Zoom'da kara nasıl büyüyüp küçülüyorsa dalga da öyle büyür, yerinden kaymaz.
// Eskiden desen ekranın sol kenarına bağlıydı ve ölçeği 1,85'te kilitleniyordu: zoom değişince deniz karanın altında koşuyordu.
// Desen kademelidir: dalga ekranda çok büyüyünce iki kat sıkı kademe üstüne yumuşakça gelir. İki kademe de dünyaya çakılıdır,
// akış hızı doku pikseliyle verilir; geçişte sıçrama ve hızlanma olmaz.
const K = 2.85;                 // sıfırıncı kademede bir doku pikselinin dünyadaki boyu
const ALT = 0.62;               // dalganın ekrandaki ölçeği ALT ile 2·ALT arasında kalır
const GECIS = 0.55;             // kademenin bu oranından sonra sıkı kademe belirir
const PAY = 8;                  // ekran kenarındaki taşma (px)
const DOKU = 512;

const kes = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const mod = (v) => ((v % DOKU) + DOKU) % DOKU;

export class Deniz {
  constructor(scene) {
    this.scene = scene;
    this.t = 0;
    this.kis = this.gece = 0;
    this.renk = 0xffffff;
    this.derin = scene.oceanDeepTile;
    this.parilti = scene.oceanCausticsTile;
    this.siki = this.derin ? scene.add.tileSprite(0, 0, 64, 64, 'ocean_deep').setOrigin(0.5, 0.5).setScrollFactor(0).setDepth(-99.5).setVisible(false) : null;
    // Çizimden hemen önce: kameranın o karedeki son yeri kullanılır, deniz karanın bir kare gerisinde kalmaz
    this._ciz = () => this.ciz();
    scene.events.on('prerender', this._ciz);
    scene.events.once('shutdown', () => scene.events.off('prerender', this._ciz));
  }

  /** Her kare: saat (sn), kış payı 0..1, gece payı 0..1, gece renk çarpanı */
  guncelle(t, kis, gece, nm) {
    this.t = t; this.kis = kis; this.gece = gece;
    const r = Math.round((255 - kis * 81) * nm[0]), g = Math.round((255 - kis * 55) * nm[1]), b = Math.round((255 - kis * 35) * nm[2]);
    this.renk = (r << 16) | (g << 8) | b;
  }

  /** Döşemeyi ekrana yay ve dünyaya çak. k: doku pikselinin dünyadaki boyu; ax, ay: akış (doku pikseli) */
  _yay(s, z, k, ax, ay) {
    const cam = this.scene.cameras.main, w = cam.width, h = cam.height;
    if (s.width !== w + PAY * 2 || s.height !== h + PAY * 2) s.setSize(w + PAY * 2, h + PAY * 2);
    s.setPosition(w / 2, h / 2).setScale(1 / z).setTileScale(z * k, z * k);
    s.tilePositionX = mod((cam.scrollX + w / 2 - (w / 2 + PAY) / z) / k + ax);
    s.tilePositionY = mod((cam.scrollY + h / 2 - (h / 2 + PAY) / z) / k + ay);
  }

  ciz() {
    const { derin, siki, parilti, t } = this;
    if (!derin || !derin.visible) { siki?.setVisible(false); return; }
    const z = Math.max(0.015, this.scene.cameras.main.zoom), e = Math.log2((z * K) / ALT), n = Math.floor(e), f = e - n, k = K * 2 ** -n;
    this._yay(derin, z, k, t * 14, t * 7);
    if (derin.tintTopLeft !== this.renk) derin.setTint(this.renk);
    let a = kes((f - GECIS) / (1 - GECIS));
    a = a * a * (3 - 2 * a);
    siki.setVisible(a > 0.004);
    if (a > 0.004) { this._yay(siki, z, k / 2, t * 14, t * 7); siki.setAlpha(a); if (siki.tintTopLeft !== this.renk) siki.setTint(this.renk); }
    if (!parilti) return;
    // Parıltı tek katmandır: kademe değişirken sönük olduğundan değişim görünmez
    const kenar = 1 - (2 * f - 1) ** 6, kis = 0.14 + 0.03 * Math.sin(t * 0.9);
    const p = (kis + (0.06 - kis) * this.kis) * (1 - 0.75 * this.gece) * kenar;
    parilti.setVisible(p > 0.004 && this.scene.power?.tier !== 'min');
    if (parilti.visible) { this._yay(parilti, z, k * 0.92, -t * 19, t * 12); parilti.setAlpha(p); }
  }
}
