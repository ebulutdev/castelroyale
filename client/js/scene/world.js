// Mevsim, atmosfer, okyanus ve kıta görünümü. BlitzScene'in parçası: buradaki "this" sahnedir (scene.js birleştirir).
import { store, mapKey } from '../store.js';
import { sfx } from '../sfx.js';
import { ContinentTileStreamer } from '../mapTiles.js';
import { QuadGfx } from '../worldfx.js';
import { WORLD_SCALE } from './base.js';
import { GpuWeatherLayer } from '../weather_gpu.js';
import { SHADE_N, SHADE_M, cloudField, cloudOffset, rainAt, stormAt } from '../weather.js';

// Bulut gölgesi deseni: fp/sky.js ile aynı alan, aynı yer. 1 m = 13,5765 × 9,6 mantıksal birim
const SHADE_TEX = SHADE_N * 2, SHADE_SX = (SHADE_M * 13.5765 * WORLD_SCALE) / SHADE_TEX, SHADE_SY = (SHADE_M * 9.6 * WORLD_SCALE) / SHADE_TEX;

export default {
  /** Etkin haritanın küçük (2048) overview'larını yükleme kuyruğuna ekler; eklenen sayıyı döner */
  _queueSmallOverviews(c3d, mapId) {
    let n = 0;
    if (!c3d?.seasons) return n;
    for (const [sName, sMeta] of Object.entries(c3d.seasons)) {
      // Küçük (2048) overview her mevsim için hemen yüklenir; masaüstünde 4096 olan akışla sonradan gelir
      const ovUrl = sMeta?.overviewSmall || sMeta?.overview;
      const key = mapKey(`cont3d_ov_${sName}`, mapId);
      if (ovUrl && !this.textures.exists(key)) { this.load.image(key, ovUrl); n++; }
    }
    // Ay ışıklı gece render'ları ('<mevsim>_n'): küçük overview'ları da hazır olsun
    for (const [sName, sMeta] of Object.entries(c3d.nights || {})) {
      const ovUrl = sMeta?.overviewSmall || sMeta?.overview;
      const key = mapKey(`cont3d_ov_${sName}_n`, mapId);
      if (ovUrl && !this.textures.exists(key)) { this.load.image(key, ovUrl); n++; }
    }
    return n;
  },

  /**
   * Harita (2/3/6/8 kişilik) değişimi: eski haritanın karo akışı ve tüm dokuları GPU'dan silinir, yeni haritanın
   * küçük overview'ları yüklenip yeni akış kurulur. store.continent3d / store.mapId main.js'te önceden ayarlanır.
   */
  switchContinentMap(mapId, onReady = null) {
    const prevId = this.tileStreamer?.mapId ?? this._ovMapId ?? 'm8';
    this.tileStreamer?.destroy();
    this.tileStreamer = null;
    // Eski dokuları gösteren katmanları önce gizle (silinen dokuya bağlı görüntü kalmasın)
    for (const img of [this.overviewImg, this.overviewBlendImg, this.overviewNightImg]) {
      if (img) img.setTexture('__DEFAULT').setVisible(false).setAlpha(img === this.overviewImg ? 1 : 0);
    }
    if (prevId !== mapId) {
      const pre = mapKey('', prevId);
      for (const k of this.textures.getTextureKeys()) if (k.startsWith(pre)) this.textures.remove(k);
    }
    this._ovMapId = mapId;
    const finish = () => {
      if (this._ovMapId !== mapId) return;   // bu arada başka haritaya geçildi
      this.tileStreamer = new ContinentTileStreamer(this);
      const k = this._resolveOverviewKey(this.activeMapSeason || 'spring');
      if (k) {
        if (!this.overviewImg) {
          this.overviewImg = this.add.image(0, 0, k).setOrigin(0, 0).setDepth(2);
          this.overviewBlendImg = this.add.image(0, 0, k).setOrigin(0, 0).setDepth(2.5).setAlpha(0).setVisible(false);
          this.overviewNightImg = this.add.image(0, 0, k).setOrigin(0, 0).setDepth(3.65).setAlpha(0).setVisible(false);
        }
        this.overviewImg.setTexture(k).setDisplaySize(this.tacticalW, this.tacticalH).setVisible(true);
        this.overviewBlendImg.setDisplaySize(this.tacticalW, this.tacticalH);
        this.overviewNightImg.setDisplaySize(this.tacticalW, this.tacticalH);
      }
      this._syncSoftSeasonLayers?.(0.016, true);
      onReady?.();
    };
    if (this._queueSmallOverviews(store.continent3d, mapId) > 0) {
      this.load.once('complete', finish);
      this.load.start();
    } else {
      finish();
    }
  },

  _resolveMapSeason(season) {
    const c3d = store.continent3d?.seasons;
    if (!c3d) return 'spring';
    if (c3d[season]) return season;
    if (season === 'frost' && c3d.autumn) return 'autumn';
    if (season === 'summer' && c3d.spring) return 'spring';
    if (c3d.spring) return 'spring';
    return Object.keys(c3d)[0] || 'spring';
  },

  /** Sunucu (season, seasonProgress) bilgisinden 5 duraklı (spring -> summer -> autumn -> frost -> winter) ultra-yumuşak çapraz geçiş hesaplar */
  _computeSoftSeasonState() {
    const s = store.season || 'spring';
    const p = Phaser.Math.Clamp(Number(store.seasonProgress) || 0, 0, 1);
    const smooth = (t) => {
      const x = Phaser.Math.Clamp(t, 0, 1);
      return x * x * (3 - 2 * x);
    };
    let from = 'spring', to = 'summer', blend = 0, winterFactor = 0, preload = 'summer';
    if (s === 'spring') {
      from = 'spring'; to = 'summer'; preload = 'summer';
      blend = p > 0.45 ? smooth((p - 0.45) / 0.55) : 0;
      winterFactor = 0;
    } else if (s === 'summer') {
      from = 'summer'; to = 'autumn'; preload = 'autumn';
      blend = p > 0.45 ? smooth((p - 0.45) / 0.55) : 0;
      winterFactor = 0;
    } else if (s === 'autumn') {
      from = 'autumn'; to = 'frost'; preload = 'frost';
      blend = p > 0.42 ? smooth((p - 0.42) / 0.58) : 0;
      winterFactor = blend * 0.38;
    } else {
      // Kış: önce 'frost' (yumuşak erken kırağı) ile başlar, ilk %65 boyunca (~117 sn!) yumuşakça 'winter' karına erir!
      from = 'frost'; to = 'winter'; preload = 'winter';
      blend = p < 0.65 ? smooth(p / 0.65) : 1;
      winterFactor = 0.38 + blend * 0.62;
    }
    return {
      from: this._resolveMapSeason(from),
      to: this._resolveMapSeason(to),
      preload: this._resolveMapSeason(preload),
      blend,
      winterFactor,
    };
  },

  _resolveOverviewKey(season) {
    const ms = this._resolveMapSeason(season);
    const k = mapKey(`cont3d_ov_${ms}`, this._ovMapId ?? store.mapId);
    return this.textures.exists(k) ? k : null;
  },

  _syncSoftSeasonLayers(dtSec = 0.016, fromState = false) {
    const st = this._computeSoftSeasonState();
    // Mevsim sınırı geçildiğinde (ör. yaz → sonbahar) süzülen geçiş alfası hedefin biraz gerisinde kalmış olabilir
    // (ör. 0.99): eski mevsim ekranda hâlâ %1 görünüyordu ve tek karede kayboluyordu. Bunun yerine eski mevsim
    // kalan payıyla (1 − alfa) geçiş katmanına taşınır ve aynı süzülme hızıyla söner → sınırda sıçrama yok.
    if (st.from !== this._lastFromSeason) {
      const prevFrom = this._lastFromSeason;
      const prevTo = this._lastToSeason;
      const prevA = Phaser.Math.Clamp(this._seasonBlendVisual || 0, 0, 1);
      this._lastFromSeason = st.from;
      if (prevFrom && prevFrom !== st.from && prevTo === st.from && prevA > 0.6 && prevA < 0.998) {   // prevA küçükse zaman atladı (arkada kalan sekme): doğrudan yeni görünüm
        this._seasonCarry = { season: prevFrom, a: 1 - prevA };
        this._seasonBlendVisual = 0;   // yeni geçiş, taşınan katman sönünce 0'dan yumuşakça başlar
      } else {
        this._seasonCarry = null;
        this._seasonBlendVisual = st.blend;
      }
    }
    this._lastToSeason = st.to;
    this.activeMapSeason = st.from;
    const wantBlend = st.to !== st.from && st.blend > 0.002;
    this._seasonBlendTarget = wantBlend ? st.blend : 0;
    // Ultra yumuşak süzülme (ani sıçrama imkânsız)
    // Yalnız kare döngüsü süzülmeyi ilerletir; sunucu mesajları (≈10 Hz) ek adım atmaz → geçişte sarsıntı yok
    const rate = fromState ? 0 : Math.min(1, dtSec * 0.45);
    const carry = this._seasonCarry;
    if (carry) {
      // Taşınan eski mevsim sönerken yeni geçiş 0'da bekler (geçiş katmanı tek; iki mevsim aynı anda gösterilemez)
      carry.a -= carry.a * rate;
      if (carry.a < 0.002) this._seasonCarry = null;
    } else {
      this._seasonBlendVisual += (this._seasonBlendTarget - this._seasonBlendVisual) * rate;
      if (Math.abs(this._seasonBlendTarget - this._seasonBlendVisual) < 0.001) this._seasonBlendVisual = this._seasonBlendTarget;
    }
    if (!fromState) this._winterFactorVisual += (st.winterFactor - this._winterFactorVisual) * Math.min(1, dtSec * 0.35);

    const live = this._seasonCarry;
    const a = live ? live.a : Phaser.Math.Clamp(this._seasonBlendVisual, 0, 1);
    const blendSeason = live ? live.season : st.to;
    const blendOn = live ? true : (wantBlend && a > 0.002);
    this.blendMapSeason = blendOn ? blendSeason : null;
    this._blendLayerA = blendOn ? a : 0;
    const ts = this.tileStreamer;
    const ovKeyOf = (season) => (ts ? ts.overviewKey(season) : this._resolveOverviewKey(season));

    if (this.overviewImg) {
      const k = ovKeyOf(st.from);
      if (k && this.overviewImg.texture.key !== k) this.overviewImg.setTexture(k).setDisplaySize(this.tacticalW, this.tacticalH);
      // Haritanın render'ı yoksa (ör. henüz üretilmemiş) eski haritanın görüntüsü asla kalmaz: yalnız okyanus + sınırlar
      this.overviewImg.setVisible(!!k);
    }
    if (this.overviewBlendImg) {
      const k = blendOn ? ovKeyOf(blendSeason) : null;
      if (k) {
        if (this.overviewBlendImg.texture.key !== k) this.overviewBlendImg.setTexture(k).setDisplaySize(this.tacticalW, this.tacticalH);
        this.overviewBlendImg.setVisible(true).setAlpha(a);
      } else {
        this.overviewBlendImg.setVisible(false).setAlpha(0);
      }
    }
    // Gece / gündüz: gece katmanı, mevsim geçişinde baskın olan mevsimin ay ışıklı render'ı
    const dn = this.dayNight;
    // Sunucu mesajından gelen çağrı gece süzülmesini ilerletmez (yalnız kare döngüsü ilerletir → sabit hız)
    const nA = dn ? (fromState ? dn.night : dn.step(dtSec)) : 0;
    // Gece sürerken gece karosu mevsimi kilitli kalır: gece ortasında '<mevsim>_n' anahtarı aniden
    // değişirse (geçiş alfası 0.5'i aşınca / mevsim sınırı) tüm zemin tek karede başka renge sıçrıyordu.
    // Yalnız gece neredeyse bittiğinde (ya da hiç başlamamışken) baskın mevsime geçilir.
    const nWant = blendOn && !live && a > 0.5 ? st.to : st.from;
    // Kilit yalnız o an gösterilen mevsimlerden biriyse geçerli: sekme uzun süre arkada kalıp bir geceden ötekine
    // atlayınca kış gecesi sonbahar zemininde kalıyordu.
    const held = this._nightSeasonLatch;
    const nSeason = held && nA > 0.02 && (held === st.from || held === st.to) ? held : nWant;
    this._nightSeasonLatch = nSeason;
    this.nightMapSeason = nSeason;
    const nKey = dn && nA > 0.002 && dn.hasNightTiles(nSeason) ? `${nSeason}_n` : null;
    this._nightKey = nKey;
    this._nightA = nA;
    // Gece karoları görünümü tamamen kaplamıyorsa (zoom/pan ile yeni karo yükleniyor ya da overview seviyesi)
    // gece genel bakışı gündüz karolarını örter; hepsi hazır olunca ~0.3 sn'de çekilir. Eskiden genel bakış
    // gündüz karolarının ALTINDAYDI: gece zoom yapınca yeni bölgede gündüz karosu parlayıp sonra kararıyordu.
    const coverT = ts?._nightReady ? 0 : 1;
    // Örtü ANINDA gelir (eksik bölgede tek kare bile gündüz sızmasın), yalnız çekilirken yumuşar
    if (this._ovNightCover === undefined || coverT > this._ovNightCover) this._ovNightCover = coverT;
    else if (!fromState) {
      this._ovNightCover += (coverT - this._ovNightCover) * (1 - Math.exp(-dtSec / 0.3));
      if (Math.abs(coverT - this._ovNightCover) < 0.002) this._ovNightCover = coverT;
    }
    if (this.overviewNightImg) {
      const k = nKey ? ovKeyOf(nKey) : null;
      if (k) {
        if (this.overviewNightImg.texture.key !== k) this.overviewNightImg.setTexture(k).setDisplaySize(this.tacticalW, this.tacticalH);
        this.overviewNightImg.setVisible(true).setAlpha(nA * this._ovNightCover);
      } else if (this.overviewNightImg.visible) {
        this.overviewNightImg.setVisible(false).setAlpha(0);
      }
    }
    ts?.update(st.from, blendOn ? blendSeason : null, a, nKey, nA);
  },

  _buildTorchGlowTexture() {
    if (this.textures.exists('torch_glow')) return;
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(255, 224, 140, 0.95)');
    g.addColorStop(0.32, 'rgba(255, 146, 48, 0.45)');
    g.addColorStop(0.7, 'rgba(220, 88, 22, 0.14)');
    g.addColorStop(1, 'rgba(220, 88, 22, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    this.textures.addCanvas('torch_glow', c);
  },

  _buildAtmosphereTextures() {
    // 1) Bulut gölgesi: döşenen tek desen (weather.js), komutan gözündeki gölgeyle aynı yerdedir
    if (!this.textures.exists('cloud_shade')) {
      const S = SHADE_TEX, N = SHADE_N, F = cloudField(), c = document.createElement('canvas');
      c.width = c.height = S;
      const ctx = c.getContext('2d'), img = ctx.createImageData(S, S), d = img.data;
      for (let y = 0, o = 0; y < S; y++) for (let x = 0; x < S; x++, o += 4) {
        const u = x / 2, v = y / 2, i = u | 0, j = v | 0, a = u - i, b = v - j, i1 = (i + 1) % N, j1 = (j + 1) % N;
        const f = ((F[j * N + i] * (1 - a) + F[j * N + i1] * a) * (1 - b) + (F[j1 * N + i] * (1 - a) + F[j1 * N + i1] * a) * b) / 255;
        const t = Phaser.Math.Clamp((f - 0.53) / 0.26, 0, 1);
        d[o] = 7; d[o + 1] = 16; d[o + 2] = 28; d[o + 3] = 255 * t * t * (3 - 2 * t);
      }
      ctx.putImageData(img, 0, 0);
      this.textures.addCanvas('cloud_shade', c);
    }

    // 1b) Gece sis bulutları: alan-bükülmeli fBm gürültüsünden yumuşak, tüylü kenarlı sis kütleleri (3 çeşit).
    //     Yoğun gövde koyu arduvaz-lacivert, üst kenarlar ay ışığıyla hafif aydınlanır → hacimli ama beyaza yanmaz.
    //     Ayrıca gece kenar karartması (vinyet): ekran kenarlarını derin laciverte indirir, ortayı açık bırakır.
    for (let v = 0; v < 3; v++) {
      const key = 'night_fog_' + v;
      if (this.textures.exists(key)) continue;
      const W = 512, H = 288;
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const ctx = c.getContext('2d');
      const img = ctx.createImageData(W, H);
      // Tohumlu değer gürültüsü
      const G = 64, grid = new Float32Array(G * G);
      let seed = 9001 + v * 7919;
      for (let k = 0; k < grid.length; k++) { seed = (seed * 16807) % 2147483647; grid[k] = seed / 2147483647; }
      const vn = (x, y) => {
        const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
        const u = xf * xf * (3 - 2 * xf), w = yf * yf * (3 - 2 * yf);
        const g = (a, b) => grid[((b & (G - 1)) * G) + (a & (G - 1))];
        const a0 = g(xi, yi) + (g(xi + 1, yi) - g(xi, yi)) * u;
        const a1 = g(xi, yi + 1) + (g(xi + 1, yi + 1) - g(xi, yi + 1)) * u;
        return a0 + (a1 - a0) * w;
      };
      const fbm = (x, y) => { let s = 0, a = 0.5, f = 1; for (let o = 0; o < 5; o++) { s += a * vn(x * f, y * f); f *= 2.03; a *= 0.5; } return s; };
      const dens = new Float32Array(W * H);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const nx = x / W, ny = y / H;
          // Alan bükme: tüylü, akışkan sis kıvrımları
          const wx = fbm(nx * 3 + 11 + v, ny * 3) * 1.6, wy = fbm(nx * 3 + 4, ny * 3 + 7 + v) * 1.6;
          const n = fbm(nx * 4.2 + wx, ny * 4.2 + wy);
          // Yumuşak elips maske (alt kenar biraz daha düz → bulut tabanı)
          const dx = (nx - 0.5) / 0.48, dy = (ny - 0.54) / (ny > 0.54 ? 0.40 : 0.46);
          const m = Math.max(0, 1 - (dx * dx + dy * dy));
          dens[y * W + x] = Math.max(0, (n - 0.30) * 2.1) * Math.pow(m, 0.85);
        }
      }
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const k = y * W + x, d = dens[k];
          const t = Math.min(1, d);
          const a = t * t * (3 - 2 * t);
          // Üst kenar ay ışığı: yukarıdaki yoğunluk düşükse kenar aydınlanır
          const up = y > 10 ? dens[k - 10 * W] : 0;
          const rim = Math.max(0, Math.min(1, (d - up) * 2.4)) * (1 - t * 0.5);
          const off = k * 4;
          // Ay ışığında sis: koyu denizin üstünde okunması için denizden açık, soğuk gri-mavi (gövde koyu, kenar aydınlık)
          img.data[off] = 62 + rim * 96 + (1 - t) * 22;
          img.data[off + 1] = 74 + rim * 100 + (1 - t) * 24;
          img.data[off + 2] = 102 + rim * 104 + (1 - t) * 26;
          img.data[off + 3] = Math.round(a * 235);
        }
      }
      ctx.putImageData(img, 0, 0);
      this.textures.addCanvas(key, c);
    }
    if (!this.textures.exists('night_vignette')) {
      const S = 256;
      const c = document.createElement('canvas');
      c.width = S; c.height = S;
      const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(S / 2, S / 2, S * 0.18, S / 2, S / 2, S * 0.72);
      g.addColorStop(0, 'rgba(4, 7, 18, 0)');
      g.addColorStop(0.45, 'rgba(4, 7, 18, 0.10)');
      g.addColorStop(0.75, 'rgba(4, 7, 18, 0.42)');
      g.addColorStop(1, 'rgba(3, 5, 14, 0.80)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, S, S);
      this.textures.addCanvas('night_vignette', c);
    }

    // 2) Sağ-üstten sol-alta sıcak kuzey altın saat güneş yıkaması
    if (!this.textures.exists('warm_sun_wash')) {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 256;
      const ctx = c.getContext('2d');
      const g = ctx.createLinearGradient(256, 0, 0, 256);
      g.addColorStop(0, 'rgba(255, 224, 158, 0.22)');
      g.addColorStop(0.42, 'rgba(255, 210, 130, 0.05)');
      g.addColorStop(1, 'rgba(28, 56, 92, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 256);
      this.textures.addCanvas('warm_sun_wash', c);
    }
  },

  _initLivingAtmosphere() {
    // Bulut gölgeleri: ekranı kaplayan tek döşeme; desen dünyaya çakılıdır ve ortak rüzgârla kayar
    this.cloudShade = this.add.tileSprite(0, 0, 64, 64, 'cloud_shade').setOrigin(0.5, 0.5).setScrollFactor(0).setDepth(4820).setAlpha(0);

    // Kar, tipi, yağmur, yaprak, polen: tek atlas, tek çizim. Doku ilk ihtiyaçta iner
    this.weatherLayer = null;
    this._weatherAsked = false;
    this._climate = { rain: 0, storm: 0, snow: 0, leaves: 0, pollen: 0 };

    // Gece sis halkası: adanın çevresindeki denizde, kıyıyı saran bir halka hâlinde süzülen sis bulutları
    // (+ karanın üstünde birkaç ince tül). Işık haritasının (4880) üstünde, meşale alevlerinin (4890) altında.
    // Gece çökerken dışarıdan kıyıya doğru toplanır; şafakta genişleyip dağılarak yumuşakça açılır.
    this.nightClouds = [];
    if (this.textures.exists('night_fog_0')) {
      const baseSc = (this.tacticalW * 0.34) / 512;
      let seed = 4242;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      const RING = 18, INNER = 5;
      for (let i = 0; i < RING + INNER; i++) {
        const inner = i >= RING;
        const spr = this.add.image(0, 0, 'night_fog_' + (i % 3))
          .setDepth(inner ? 4881 : 4882 + rnd() * 0.5).setAlpha(0).setVisible(false)
          .setFlipX(rnd() < 0.5);
        this.nightClouds.push({
          spr, inner,
          th: inner ? rnd() * Math.PI * 2 : (i / RING) * Math.PI * 2 + (rnd() - 0.5) * 0.25,
          rr: inner ? 0.08 + rnd() * 0.24 : 0.41 + rnd() * 0.11,        // elips yarıçap oranı (halka kıyıyı sarar)
          w: inner ? 0.26 + rnd() * 0.12 : 0.72 + rnd() * 0.28,        // görünürlük ağırlığı
          sc: baseSc * (inner ? 1.25 + rnd() * 0.5 : 0.85 + rnd() * 0.55),
          om: (0.0035 + rnd() * 0.003) * (inner ? 0.6 : 1),            // yörünge hızı (rad/sn)
          ph: rnd() * Math.PI * 2,
        });
      }
    }
    this.nightVignette = this.textures.exists('night_vignette')
      ? this.add.image(0, 0, 'night_vignette').setOrigin(0.5, 0.5).setScrollFactor(0).setDepth(4884).setAlpha(0).setVisible(false)
      : null;

    // Sıcak güneş aydınlatması (ekran kilitli, kamera zoom'una göre ters ölçekli)
    const vw = Math.max(320, this.scale.width);
    const vh = Math.max(400, this.scale.height);
    if (this.textures.exists('warm_sun_wash')) {
      this.sunWashImg = this.add.image(vw / 2, vh / 2, 'warm_sun_wash')
        .setDisplaySize(vw + 8, vh + 8).setOrigin(0.5, 0.5).setScrollFactor(0)
        .setBlendMode(Phaser.BlendModes.SCREEN).setAlpha(0.55).setDepth(4830);
    }

    // Süzülen 3 martı silüeti
    this.atmoGfx = new QuadGfx(this, 4860);
    this.seabirds = [
      { cx: 0.16, cy: 0.16, rx: 0.12, ry: 0.08, speed: 0.16, phase: 0.4, wingPh: 0.0 },
      { cx: 0.84, cy: 0.22, rx: 0.11, ry: 0.09, speed: -0.14, phase: 2.3, wingPh: 2.1 },
      { cx: 0.78, cy: 0.84, rx: 0.13, ry: 0.07, speed: 0.13, phase: 4.1, wingPh: 4.4 },
    ];
  },

  _populateLivingLandmarks(continent) {
    for (const l of this.landmarkSprites) l.destroy();
    this.landmarkSprites = [];
    this._coastEdgePaths = [];
    this._lakeCenters = [];
    if (!continent) return;

    for (const e of continent.edges || []) {
      if (e.zoneB === -1 && e.path?.length > 1) {
        this._coastEdgePaths.push(e.path.map(([x, y]) => [x * WORLD_SCALE, y * WORLD_SCALE]));
      }
    }
    const profile = this.power?.profile || 'balanced';
    for (const z of continent.zones || []) {
      const wx = z.cx * WORLD_SCALE;
      const wy = z.cy * WORLD_SCALE;
      if (z.biome === 'lake_fish') {
        this._lakeCenters.push({ wx, wy, phase: (z.id * 1.73) % 6.28 });
      }
      // Bereketli tarlalarda dönen 3D Cycles yel değirmeni (merkezdeki %60 çayırı açık bırakarak kenar odakta!)
      if (z.biome === 'fertile' && !z.isSpawn && this.textures.exists('anim_fertile_mill')) {
        const sp = this.add.sprite(wx + 190, wy - 140, 'anim_fertile_mill', 0)
          .setOrigin(0.5, 0.72).setScale(0.72).setDepth(45);
        if (profile !== 'eco' && this.anims.exists('spin_mill')) sp.play('spin_mill');
        this.landmarkSprites.push(sp);
      }
    }
  },

  _syncOceanAndAtmosphere(time, dtSec) {
    const cam = this.cameras.main;
    const z = Math.max(0.015, cam.zoom);
    const vw = Math.max(320, this.scale.width);
    const vh = Math.max(400, this.scale.height);
    const invZ = 1 / z;
    const tSec = time * 0.001;
    // Yumuşak çift katmanlı mevsim çapraz geçişini her karede pürüzsüzce güncelle!
    this._syncSoftSeasonLayers(dtSec);
    const wf = Phaser.Math.Clamp(this._winterFactorVisual || 0, 0, 1);
    const nightN = Phaser.Math.Clamp(this.dayNight?.night || 0, 0, 1);

    // 1) Sonsuz 2 katmanlı 4D okyanus — kamera zoom'undan bağımsız %100 viewport kaplar!
    const ts = Phaser.Math.Clamp(z * 2.85, 0.28, 1.85);
    const worldCx = cam.scrollX + cam.width * 0.5;
    const worldCy = cam.scrollY + cam.height * 0.5;
    if (this.oceanDeepTile) {
      this.oceanDeepTile
        .setPosition(vw / 2, vh / 2)
        .setSize(vw + 16, vh + 16)
        .setScale(invZ)
        .setTileScale(ts, ts);
      this.oceanDeepTile.tilePositionX = (worldCx * z) / ts + tSec * 14;
      this.oceanDeepTile.tilePositionY = (worldCy * z) / ts + tSec * 7;
      // Gece: kara gece karosuna geçip karardığı oranda deniz de kararır (aynı sprite gece çarpanı)
      const nm = this.dayNight?.spriteMul || [1, 1, 1];
      const rO = Math.round((255 - wf * (255 - 174)) * nm[0]);
      const gO = Math.round((255 - wf * (255 - 200)) * nm[1]);
      const bO = Math.round((255 - wf * (255 - 220)) * nm[2]);
      this.oceanDeepTile.setTint((rO << 16) | (gO << 8) | bO);
    }
    if (this.oceanCausticsTile) {
      this.oceanCausticsTile
        .setPosition(vw / 2, vh / 2)
        .setSize(vw + 16, vh + 16)
        .setScale(invZ)
        .setTileScale(ts * 0.92, ts * 0.92)
        .setAlpha(Phaser.Math.Linear(0.14 + 0.03 * Math.sin(tSec * 0.9), 0.06, wf) * (1 - 0.75 * nightN));
      this.oceanCausticsTile.tilePositionX = (worldCx * z) / (ts * 0.92) - tSec * 19;
      this.oceanCausticsTile.tilePositionY = (worldCy * z) / (ts * 0.92) + tSec * 12;
    }
    if (this.sunWashImg) {
      this.sunWashImg
        .setPosition(vw / 2, vh / 2)
        .setDisplaySize(vw + 12, vh + 12)
        .setScale(invZ * ((vw + 12) / 256), invZ * ((vh + 12) / 256))
        .setAlpha(Phaser.Math.Linear(0.48, 0.22, wf) * (1 - nightN));   // gece güneş yıkaması yok
    }

    // 2) Derin okyanus kabartma kıyı gölgesi + zarif kıyı dalgası & canlı iç göl parıltısı
    const wg = this.waterFxGfx;
    if (wg) {
      wg.clear();
      // Kıyı altına hafif güneydoğu derinlik gölgesi (adayı denizden kabartmalı şekilde ayırır!)
      const shW = Phaser.Math.Clamp(22 * (1 / Math.max(0.035, z)), 18, 95);
      wg.lineStyle(shW, 0x030a12, Phaser.Math.Linear(0.22, 0.14, wf));
      for (let i = 0; i < this._coastEdgePaths.length; i++) {
        const path = this._coastEdgePaths[i];
        wg.beginPath();
        for (let k = 0; k < path.length; k++) {
          const sx = path[k][0] + 24, sy = path[k][1] + 32;
          if (k === 0) wg.moveTo(sx, sy); else wg.lineTo(sx, sy);
        }
        wg.strokePath();
      }
      // Sert sticker parıltısı yerine ince, nefes alan yarı-saydam kıyı köpüğü fısıltısı (%42 yumuşatılmış)
      const surfWave = 0.5 + 0.5 * Math.sin(tSec * 1.45);
      const surfAlpha = Phaser.Math.Linear(0.030 + surfWave * 0.042, 0.028, wf) * (1 - 0.6 * nightN);
      const surfWidth = Phaser.Math.Linear(8 + surfWave * 6, 8, wf);
      wg.lineStyle(surfWidth, wf > 0.55 ? 0xcce2f2 : 0xaedce8, surfAlpha);
      for (let i = 0; i < this._coastEdgePaths.length; i++) {
        const path = this._coastEdgePaths[i];
        wg.beginPath();
        for (let k = 0; k < path.length; k++) {
          if (k === 0) wg.moveTo(path[k][0], path[k][1]);
          else wg.lineTo(path[k][0], path[k][1]);
        }
        wg.strokePath();
      }
      // İç göller: İlkbahar/Yaz/Sonbahar canlı parıltı + genişleyen su halkaları; Kış donmuş buz parıltısı
      for (let i = 0; i < this._lakeCenters.length; i++) {
        const lk = this._lakeCenters[i];
        if (wf < 0.72) {
          const rp1 = (tSec * 0.34 + lk.phase) % 1.0;
          const rp2 = (tSec * 0.34 + lk.phase + 0.5) % 1.0;
          const openA = (1 - wf / 0.72) * (1 - 0.65 * nightN);   // gece göl parıltısı söner
          wg.lineStyle(8, 0xd8f8ff, (1 - rp1) * 0.36 * openA);
          wg.strokeEllipse(lk.wx, lk.wy, 50 + rp1 * 210, 30 + rp1 * 125);
          wg.lineStyle(6, 0xb8ecff, (1 - rp2) * 0.28 * openA);
          wg.strokeEllipse(lk.wx + 38, lk.wy - 22, 36 + rp2 * 165, 22 + rp2 * 96);
          const gl = 0.5 + 0.5 * Math.sin(tSec * 2.4 + lk.phase * 2);
          wg.fillStyle(0xe8fbff, (0.18 + gl * 0.22) * openA);
          wg.fillEllipse(lk.wx - 24, lk.wy - 14, 48 + gl * 22, 16);
        }
        if (wf > 0.35) {
          wg.fillStyle(0xdcf0ff, ((wf - 0.35) / 0.65) * 0.16);
          wg.fillEllipse(lk.wx, lk.wy, 210, 130);
        }
      }
    }

    // 3) Kayan bulut gölgeleri: güneş yokken (gece, yağmur, tipi) gölge de yoktur
    const profile = this.power?.profile || 'balanced';
    const showClouds = profile !== 'eco';
    this._syncWeather(time, dtSec, z, nightN, wf, profile);
    const cl = this.cloudShade;
    if (cl) {
      const a = showClouds ? 0.30 * (1 - nightN) * (1 - 0.8 * Math.max(this.weatherLayer?.rainAmt || 0, this.weatherLayer?.blizAmt || 0)) : 0;
      if (cl.visible !== a > 0.004) cl.setVisible(a > 0.004);
      if (a > 0.004) {
        cl.setAlpha(a).setPosition(vw / 2, vh / 2).setSize(vw + 16, vh + 16).setScale(invZ).setTileScale(SHADE_SX * z, SHADE_SY * z);
        cl.tilePositionX = (worldCx - (vw / 2 + 8) * invZ) / SHADE_SX - (cloudOffset(0) / SHADE_M) * SHADE_TEX;
        cl.tilePositionY = (worldCy - (vh / 2 + 8) * invZ) / SHADE_SY - (cloudOffset(1) / SHADE_M) * SHADE_TEX;
      }
    }

    // 3b) Gece sis halkası. nA: gecenin yumuşatılmış oranı; open = 1 - nA ile bulutlar dışarı doğru genişleyip
    //     büyüyerek incelir (şafakta "açılma"), gece çökerken aynı yoldan kıyıya toplanır. Zoom yaklaştıkça
    //     sürekli incelir (oyunu kapatmaz). Her bulut kendi fazında hafifçe nefes alır ve döner.
    if (this.nightClouds?.length) {
      const nA = nightN * nightN * (3 - 2 * nightN);
      const open = 1 - nA;
      const zf = 1 - 0.65 * Phaser.Math.Clamp((z - 0.10) / 0.45, 0, 1);
      const cxW = this.tacticalW / 2, cyW = this.tacticalH / 2;
      for (let i = 0; i < this.nightClouds.length; i++) {
        const nc = this.nightClouds[i];
        nc.th += nc.om * dtSec;
        const breath = 0.88 + 0.12 * Math.sin(tSec * 0.21 + nc.ph);
        const a = 0.62 * nc.w * nA * zf * breath;
        const vis = showClouds && a > 0.004;
        if (nc.spr.visible !== vis) nc.spr.setVisible(vis);
        if (!vis) continue;
        const r = nc.rr * (1 + (nc.inner ? 0.6 : 0.32) * open) + 0.012 * Math.sin(tSec * 0.13 + nc.ph);
        nc.spr.setPosition(cxW + Math.cos(nc.th) * this.tacticalW * r, cyW + Math.sin(nc.th) * this.tacticalH * r);
        const sc = nc.sc * (1 + 0.45 * open) * (0.97 + 0.03 * Math.sin(tSec * 0.17 + nc.ph * 1.7));
        nc.spr.setScale(sc, sc * 0.82).setRotation(0.06 * Math.sin(tSec * 0.05 + nc.ph)).setAlpha(a);
      }
    }
    if (this.nightVignette) {
      const vA = 0.85 * nightN * nightN * (3 - 2 * nightN);
      const on = vA > 0.004;
      if (this.nightVignette.visible !== on) this.nightVignette.setVisible(on);
      if (on) {
        this.nightVignette.setPosition(vw / 2, vh / 2)
          .setScale(invZ * ((vw + 24) / 256), invZ * ((vh + 24) / 256)).setAlpha(vA);
      }
    }

    // 4) Süzülen martılar
    const ag = this.atmoGfx;
    if (ag) {
      ag.clear();
      const view = cam.worldView;
      // Deniz üzerinde yavaşça süzülen 3 zarif martı silüeti (gece martı yok)
      if (profile !== 'eco' && nightN < 0.5) {
        const wingS = Phaser.Math.Clamp(9 * invZ, 5, 110);
        ag.lineStyle(Math.max(1.5 * invZ, 1.5), 0xf6f9fc, 0.72);
        for (let i = 0; i < this.seabirds.length; i++) {
          const sb = this.seabirds[i];
          const ang = tSec * sb.speed + sb.phase;
          const bx = (sb.cx + Math.cos(ang) * sb.rx) * this.tacticalW;
          const by = (sb.cy + Math.sin(ang) * sb.ry) * this.tacticalH;
          if (bx < view.x - 100 || bx > view.right + 100 || by < view.y - 100 || by > view.bottom + 100) continue;
          const flap = Math.sin(tSec * 5.2 + sb.wingPh) * wingS * 0.42;
          ag.beginPath();
          ag.moveTo(bx - wingS, by - flap);
          ag.lineTo(bx, by + wingS * 0.22);
          ag.lineTo(bx + wingS, by - flap);
          ag.strokePath();
        }
      }
    }
  },

  /** Hava olayları: takvim komutan gözüyle ortaktır (weather.js). Uzak bakışta kıta okunsun diye söner. */
  _syncWeather(time, dtSec, z, nightN, wf, profile) {
    const c = this._climate, season = store.season || 'spring', p = Number(store.seasonProgress) || 0;
    const live = store.mode === 'playing' || store.mode === 'landing';
    c.rain = live ? rainAt(season, p) : 0;
    c.storm = live ? stormAt(season, p) : 0;
    c.snow = live ? Phaser.Math.Clamp((wf - 0.42) / 0.45, 0, 1) * 0.75 + c.storm * 0.25 : 0;
    c.leaves = live && season === 'autumn' ? (1 - 0.7 * c.rain) * (1 - Phaser.Math.Clamp((p - 0.6) / 0.35, 0, 0.8)) : 0;
    c.pollen = live && (season === 'spring' || season === 'summer') ? 0.7 * (1 - c.rain) : 0;
    let W = this.weatherLayer;
    if (!W) {
      if (!(c.rain + c.snow + c.leaves + c.pollen > 0.02)) return;
      if (!this.textures.exists('snow_atlas')) {
        if (this._weatherAsked) return;
        this._weatherAsked = true;
        this.load.atlas('snow_atlas', 'assets/fx/snow_atlas.webp', 'assets/fx/snow_atlas.json');
        this.load.start();
        return;
      }
      W = this.weatherLayer = new GpuWeatherLayer(this);
    }
    const near = Phaser.Math.Clamp((z - 0.08) / 0.12, 0, 1);
    W.setClimate(c);
    W.update(time, dtSec, near * (1 - 0.45 * nightN), profile === 'eco' ? 0.4 : profile === 'balanced' ? 0.75 : 1);
  },

  /** Deniz sesi için: kamera kıyıya ne kadar yakın (0 = iç kara, 1 = kıyı ekranın ortasında). ~2 Hz'de hesaplanır. */
  _coastNearness(time) {
    if (this._coastNearT && time - this._coastNearT < 500) return this._coastNearV || 0;
    this._coastNearT = time;
    const v = this.cameras.main.worldView;
    const cx = v.centerX, cy = v.centerY;
    let best = Infinity;
    for (const path of this._coastEdgePaths || []) {
      for (let i = 0; i < path.length; i += 3) {
        const d = (path[i][0] - cx) ** 2 + (path[i][1] - cy) ** 2;
        if (d < best) best = d;
      }
    }
    if (!Number.isFinite(best)) return (this._coastNearV = 0);
    const r = Math.max(v.width, v.height) * 0.5;
    // kıyı görüş alanındaysa güçlü, bir ekran ötesine kadar yumuşakça azalır
    const near = Math.max(0, Math.min(1, 1.25 - Math.sqrt(best) / (r * 1.6)));
    this._coastNearV = near * near * (3 - 2 * near);
    return this._coastNearV;
  },

  _playSfxThrottled(name, minMs = 140) {
    const now = this.time.now;
    if (now - (this._lastSfxTs[name] || 0) < minMs) return;
    this._lastSfxTs[name] = now;
    sfx[name]?.();
  },
};
