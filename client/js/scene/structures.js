// Yapıların çizimi: kale, kule, kamp, duvar, kurt ini, tuzak ve yükseltme rozetleri. BlitzScene'in parçası: buradaki "this" sahnedir (scene.js birleştirir).
import { store, TUVAL } from '../store.js';
import { UnitArt } from '../unitfx.js';
import { iso, TW2, TH2 } from '../iso.js';
import {
  WORLD_SCALE, ISO_ELLIPSE, ARMS, TIER_KIND, CAMP_KIND, isCamp, campCells, ckey, NEUTRAL_OWNER,
  hexToInt, FX_UNIT, FX_STRUCT, FX_ABANDONED, FX_PLAIN, FX_WILD, FX_YER, FX_ZEMIN, queueSpriteMips,
} from './base.js';
import { YER_DERIN } from './yerlesim.js';

const colInt = new Map();       // '#rrggbb' → sayı: her pakette yüzlerce kez sorulur
const KULE_RESIM = { 3: 'b_archer_blue', 4: 'b_fire_blue', 5: 'b_double_blue', 6: 'b_catapult_blue' };
/** Kampın resmi (art/gorsel/kamp.py): kamp_<tür>_<takım>_<seviye> */
const kampResim = (code, lv, team = 'blue') => `kamp_${CAMP_KIND[code]}_${team}_${lv}`;
/** Kampın zemini seviyesiyle gelişir (kamp_yer_1..5); beş resim gelmediyse eski iki resimden biri. fp/yerlesim.js ile aynı kural */
const kampYeri = (code, lv) => (store.manifest?.sprites?.kamp_yer_3 ? `kamp_yer_${lv}` : lv < 3 || code === 16 ? 'kamp_yer_1' : 'kamp_yer_2');
// İşçinin durduğu yer, kampın ortasından (hücre): maden arabasının yanı, kazanın başı, kütüğün önü
const ISCI_YER = { 13: [0.24, 0.74], 14: [0.54, 0.34], 16: [-0.46, 0.50] };
const ALEV0 = 'alev_0';
const SLICE_MS = 3;             // yapı görsellerini kurmaya bir karede ayrılan süre
const FALL_MS = 460, FALL_MAX = 40;
const YER_AC = 1500;            // ms: yükselen yapının yeni zemini
const cellSig = (c) => `${c.code}:${c.team}:${c.ownerId}:${c.level}:${c.structId}:${c.color || ''}:${c.neutral ? 'n' : ''}${c.gate ? 'k' : ''}`;
/** k ('gx,gy') hücresi görüş alanında mı (camera.js'teki payla aynı) */
function seen(v, k) {
  const i = k.indexOf(','), p = iso(+k.slice(0, i), +k.slice(i + 1));
  return p.x >= v.x - 360 && p.x <= v.right + 360 && p.y >= v.y - 360 && p.y <= v.bottom + 520;
}

/** Kareli levha (kapılar, art/gorsel/kapi_paket.py): kareler ilk kullanımda dokuya tanıtılır */
function kareAc(doku, s) {
  if (doku.has('0')) return;
  for (let i = 0; i < s.kare; i++) doku.add(i, 0, (i % s.sutun) * s.w, Math.floor(i / s.sutun) * s.h, s.w, s.h);
}

// Otomatik kapı: açılma/kapanma süresi (sn), askerin uzaklığı (hücre), son asker geçince açık kalma (ms), yakınlık denetimi (ms)
const KAPI_AC = 0.42, KAPI_KAPAT = 0.75, KAPI_R = 1.5, KAPI_TUT = 450, KAPI_BAK = 110;
// Meşale ışığının mevsimi: yazın kehribar, güzün kızıl, karda soluk altın (kar ışığı geri verir, daha parlak)
const KAPI_ISIK = { spring: [0xffe9cf, 0.85], summer: [0xffe2bd, 0.92], autumn: [0xffcf9e, 1.0], winter: [0xfff0dc, 1.0] };
const yumusak = (t) => t * t * (3 - 2 * t);

export default {
  /**
   * Yapı görselinin ölçüleri, dünya pikseli (manifest.bina, art/gorsel/kus.py yazar): tepe ve gövde yüksekliği, ateş ve baca yerleri.
   * Kendi modeli olmayan yapıda (sur) sabit değer.
   */
  _yapiOlcu(code, level, kapi = 0) {
    const lv = Math.min(5, Math.max(1, level || 1)), b = store.manifest?.bina?.[code === 99 ? `tower_blue_${lv}` : isCamp(code) ? kampResim(code, lv) : kapi && code <= 2 ? `b_${code === 1 ? 'wood' : 'stone'}_kapi_gy` : KULE_RESIM[code]];
    if (b) return { tepe: -b.tepe[1], govde: -b.govde[1], ates: b.ates || [], baca: b.baca || null };
    return { tepe: isCamp(code) ? 104 : 62, govde: isCamp(code) ? 70 : 48, ates: [], baca: null };
  },

  /** Tüm oyuncuların gördüğü ortak kanonik krallık rengi (0xRRGGBB) */
  _ownerColorInt(ownerId) {
    if (!ownerId || ownerId === 'wild') return 0xd97706;
    if (ownerId === NEUTRAL_OWNER) return 0x8c8a82; // tarafsız bölgede sahipsiz kalan yapı: soluk gri
    const p = store.players?.[ownerId];
    if (p?.color) {
      let v = colInt.get(p.color);
      if (v === undefined) colInt.set(p.color, (v = hexToInt(p.color)));
      return v;
    }
    return ownerId === store.myPlayerId ? 0x2e86de : 0xe03c3c;
  },

  /** Bir sprite veya yapıya o oyuncunun kanonik krallık rengini seçici GPU shader ile uygular */
  _applyTeamShader(obj, ownerId) {
    if (!this.hasTeamShader || !obj || !ownerId || ownerId === 'wild') return obj;
    obj.setPipeline('TeamColor').setTint(this._ownerColorInt(ownerId));
    obj.tintFill = obj._fxCode || FX_UNIT;   // setTint sıfırlar: görsel sınıf her renklemeden sonra yeniden yazılır
    return obj;
  },

  /** Takım rengi + görsel sınıf (base.js → FX_*). Sahipsiz/yabani nesnede ton beyaz kalır. */
  _applyFx(obj, ownerId, code) {
    if (!this.hasTeamShader || !obj) return obj;
    obj._fxCode = code;
    if (ownerId && ownerId !== 'wild') return this._applyTeamShader(obj, ownerId);
    obj.setPipeline('TeamColor').setTint(0xffffff);
    obj.tintFill = code;
    return obj;
  },

  /** Yapı görselinin sınıfı: temel (takım / sahipsiz / sade) + hasar basamağı + yapıya özgü is deseni */
  _applyStructFx(obj, ownerId, base, structId) {
    let h = 0;
    const id = String(structId || '');
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) & 1023;
    obj._fxBase = base + (h & 15) / 16;
    return this._applyFx(obj, ownerId, obj._fxBase + (this._dmgStage?.get(structId)?.stage || 0));
  },

  /** Duman: ağır hasarlı yapının çatısından tüten 16 karelik döngü (tek doku, birimlerle aynı çizim grubu) */
  _smokeSprite(x, y, scale, depth) {
    const key = 'dmg_smoke', N = 16, W = 96, H = 160;
    if (!this.textures.exists(key)) {
      const c = document.createElement('canvas'); c.width = W * 8; c.height = H * 2;
      const g = c.getContext('2d', TUVAL);
      const puff = (px, py, rad, col, al) => {
        const gr = g.createRadialGradient(px, py, 0, px, py, rad);
        gr.addColorStop(0, `rgba(${col},${al})`); gr.addColorStop(0.55, `rgba(${col},${al * 0.5})`); gr.addColorStop(1, `rgba(${col},0)`);
        g.fillStyle = gr; g.fillRect(px - rad, py - rad, rad * 2, rad * 2);
      };
      for (let f = 0; f < N; f++) {
        const ox = (f % 8) * W, oy = (f >> 3) * H;
        g.save(); g.beginPath(); g.rect(ox, oy, W, H); g.clip();
        const fl = 0.75 + 0.25 * Math.sin((f / N) * Math.PI * 6);
        puff(ox + 30, oy + H - 12, 11, '255,122,38', 0.5 * fl);
        for (let j = 0; j < 9; j++) {
          const t = (f / N + j / 9) % 1, sh = 74 + 78 * t;
          puff(ox + 30 + Math.sin(j * 2.1 + t * 3) * 4 + t * 26, oy + H - 20 - t * 108, 11 + 22 * t, `${sh | 0},${(sh * 0.97) | 0},${(sh * 0.95) | 0}`, (0.95 * Math.min(1, t * 6) * Math.pow(1 - t, 0.7)).toFixed(3));
        }
        g.restore();
      }
      const tex = this.textures.addCanvas(key, c);
      const frames = [];
      for (let f = 0; f < N; f++) { tex.add(f, 0, (f % 8) * W, (f >> 3) * H, W, H); frames.push({ key, frame: f }); }
      this.anims.create({ key: 'dmg_smoke_loop', frames, frameRate: 9, repeat: -1 });
    }
    const sp = this.add.sprite(x, y, key, 0).setOrigin(30 / W, (H - 12) / H).setScale(scale).setDepth(depth);
    this._applyFx(sp, null, FX_WILD);
    return sp.play({ key: 'dmg_smoke_loop', startFrame: Math.floor(Math.random() * N) });
  },

  /**
   * Can oranından hasar basamağı: 0 sağlam, 1 isli (< %66), 2 yanık ve dumanlı (< %33). Her pakette bakılır,
   * görsele yalnız basamak değişince dokunulur; onarımda eşik biraz geride kalır ki gidip gelmesin.
   */
  _syncStructDamage(structs) {
    const D = this._dmgStage || (this._dmgStage = new Map());
    if (this._dmgFor !== this._structRec) {   // sahne temizlendi: eski kayıtlar geçersiz
      for (const d of D.values()) d.smoke?.destroy();
      D.clear();
      this._dmgFor = this._structRec;
    }
    for (const st of structs) {
      const d = D.get(st.id), was = d ? d.stage : 0;
      const f = st.maxHp > 0 ? st.hp / st.maxHp : 1;
      const stage = f < (was === 2 ? 0.38 : 0.33) ? 2 : f < (was ? 0.71 : 0.66) ? 1 : 0;
      if (stage === was) continue;
      const rec = d || { stage: 0, smoke: null };
      rec.stage = stage;
      D.set(st.id, rec);
      const camp = isCamp(st.code), half = camp ? 0.5 : 0;
      const objs = this._cellObjs?.get(ckey(st.gx + half, st.gy + half))?.objs;
      if (objs) for (const o of objs) if (o._fxBase) { o._fxCode = o._fxBase + stage; o.tintFill = o._fxCode; }
      if (stage === 2 && !rec.smoke && st.code > 2) {
        const p = iso(st.gx + half, st.gy + half);
        const up = this._yapiOlcu(st.code, st.level).govde * (camp ? 0.7 : 0.85);
        rec.smoke = this._smokeSprite(p.x + (st.code === 99 ? 22 : camp ? 8 : 0), p.y - up, st.code === 99 ? 2.0 : camp ? 1.1 : 0.9, 1000 + (st.gx + st.gy + half * 2) * 10 + 6);
        this.structObjs.push(rec.smoke);
      } else if (stage < 2 && rec.smoke) {
        const i = this.structObjs.indexOf(rec.smoke);
        if (i >= 0) this.structObjs.splice(i, 1);
        rec.smoke.destroy(); rec.smoke = null;
      }
    }
  },

  /** Yapı yükseldiyse kısaca büyür, dibinden toz ve yaprak kalkar. Dönen: önceki seviye (yükselmediyse 0) */
  _checkUpgradePop(structId, lv, img, gx, gy) {
    if (!structId || !img) return 0;
    if (!this._structLvMap) this._structLvMap = new Map();
    const prev = this._structLvMap.get(structId);
    this._structLvMap.set(structId, lv);
    if (prev === undefined || lv <= prev || this._fpAsleep) return 0;
    const tx = img.scaleX, ty = img.scaleY;
    img.setScale(tx * 0.84, ty * 0.84);
    this.tweens.add({
      targets: img,
      scaleX: tx * 1.07,
      scaleY: ty * 1.07,
      duration: 160,
      ease: 'Back.easeOut',
      yoyo: false,
      onComplete: () => {
        if (img.scene) this.tweens.add({ targets: img, scaleX: tx, scaleY: ty, duration: 150, ease: 'Sine.easeInOut' });
      },
    });
    const p = iso(gx, gy);
    (this._acilis || (this._acilis = [])).push({ x: p.x, y: p.y, at: performance.now() });
    this.canli?.yuksel(p.x, p.y, img.depth, img.texture.key.startsWith('tower'));          // hafif toz ve birkaç yaprak
    return prev;
  },

  _placeIsoSprite(name, gx, gy, depth, alpha = 1, tint = null) {
    const p = iso(gx, gy);
    return this._placeSprite(name, p.x, p.y, depth, alpha, tint);
  },

  /** Bina resmi (manifest.sprites): dayandığı nokta (x, y) dünya pikseline oturur */
  _placeSprite(name, x, y, depth, alpha = 1, tint = null) {
    const s = store.manifest?.sprites?.[name];
    if (!s || !this.textures.exists(name)) return null;
    if (s.kare) kareAc(this.textures.get(name), s);
    const img = this.add.image(x, y, name, s.kare ? 0 : undefined)
      .setOrigin(s.ax / s.w, s.ay / s.h)
      .setScale(1 / (s.k || 2))
      .setDepth(depth)
      .setAlpha(alpha);
    if (tint !== null) img.setTint(tint);
    return img;
  },

  /** Az önce yükselen yapının çevresinde belirecek parçanın bekleyeceği süre (ms): yol ve eşya merkezden dışarı açılır */
  _acilisPay(o) {
    const L = this._acilis;
    if (!L?.length) return 0;
    if (performance.now() - L[L.length - 1].at > 2500) { L.length = 0; return 0; }
    let en = 1e9;
    for (let i = 0; i < L.length; i++) { const dx = o.x - L[i].x, dy = (o.y - L[i].y) * 1.414, d = dx * dx + dy * dy; if (d < en) en = d; }
    en = Math.sqrt(en) / 640;          // 640 px: ~9,5 m
    return en > 1.4 ? 0 : Math.min(1, en) * (YER_AC - 340);
  },

  /** Yükselen yapının yeni zemini 1,5 sn'de merkezden dışarı açılır; altında eskisi durur, o dolunca kalkar */
  _yerAc(yer, eskiAd, objs) {
    const v = this.cameras.main.worldView;
    if (yer.texture.key === eskiAd || yer.x < v.x - 200 || yer.x > v.right + 200 || yer.y < v.y - 200 || yer.y > v.bottom + 200) return;
    const eski = this._placeSprite(eskiAd, yer.x, yer.y, yer.depth - 0.1), k = yer.scaleX;
    if (!eski) return;
    this._applyFx(eski, null, FX_ZEMIN);
    objs.push(eski);          // yapı bu sürede yıkılırsa o da kalkar
    yer.setScale(k * 0.3).setAlpha(0);
    this.tweens.add({ targets: yer, scaleX: k, scaleY: k, duration: YER_AC, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: yer, alpha: 1, duration: YER_AC * 0.45, ease: 'Sine.easeOut' });
    this.tweens.add({ targets: eski, alpha: 0, delay: YER_AC * 0.6, duration: YER_AC * 0.6 });
  },

  /** Yapının dibindeki toprak ve döşeme: yapılardan ayrı, zemine yapışık resim (komşu binanın üstüne binmez) */
  _placeYer(name, gx, gy, depthBase, alpha, tint) {
    const img = this._placeIsoSprite(name, gx, gy, depthBase === 1000 ? YER_DERIN + 0.5 : depthBase - 5, alpha, tint);
    if (img && tint === null) this._applyFx(img, null, FX_ZEMIN);
    return img;
  },

  /** Kapı resimleri (24 doku, ~90 MB) yalnız o türden ilk kapı kurulunca iner; inene kadar yerinde düz duvar ya da kule durur */
  _kapiHazir(ad) {
    const S = store.manifest?.sprites;
    if (this.textures.exists(ad) || !S?.[ad]?.file) return true;
    const inen = this._kapiInen ||= new Set();
    if (inen.has(ad)) return false;
    inen.add(ad);
    const L = new Phaser.Loader.LoaderPlugin(this);
    for (const e of ['', '_isik', '_safak']) if (S[ad + e]?.file) L.image(ad + e, S[ad + e].file);
    L.once('complete', () => {
      if (!this.textures.exists(ad)) return;
      if (this.hasTeamShader) queueSpriteMips(this.game);
      this.karOrtu?.indir();
      for (const [k, h] of this._cellObjs || []) if (h.sig.endsWith('k')) this._markCells(k);
    });
    L.start();
    return false;
  },

  _composeStructures(cellsMap, { onlyKeys = null, depthBase = 1000, alpha = 1, tint = null, collectHits = false } = {}) {
    const B = store.manifest?.barriers;
    const objs = [];
    const hits = [];
    let kapiK = null;

    for (const k of onlyKeys || cellsMap.keys()) {
      const c = cellsMap.get(k);
      if (!c) continue;
      const [gx, gy] = k.split(',').map(Number);
      const d = depthBase + (gx + gy) * 10;

      const useTeamColor = tint === null && alpha >= 0.99 && !!c.ownerId && c.ownerId !== 'wild';
      const shadeOwner = c.neutral ? NEUTRAL_OWNER : c.ownerId;
      const fxBase = c.neutral ? FX_ABANDONED : FX_STRUCT;

      if (c.code === 99) {
        const cLv = Math.min(5, Math.max(1, c.level || 1));
        const tk = `tower_${c.team}_${cLv}`;
        const img = this._placeIsoSprite(tk, gx, gy, d + 2, alpha, tint);
        if (img) {
          if (useTeamColor) this._applyStructFx(img, shadeOwner, fxBase, c.structId);
          const once = this._checkUpgradePop(c.structId, cLv, img, gx, gy);
          objs.push(img);
          const yer = this._placeYer(tk + '_yer', gx, gy, depthBase, alpha, tint);
          if (yer) { objs.push(yer); if (once) this._yerAc(yer, `tower_${c.team}_${once}_yer`, objs); }
          if (collectHits) hits.push({ img, gx, gy, structId: c.structId });
        }
        continue;
      }

      if (isCamp(c.code)) {
        const lv = Math.min(5, Math.max(1, c.level || 1));
        const img = this._placeIsoSprite(kampResim(c.code, lv, c.team), gx, gy, d + 2, alpha, tint);
        if (img) {
          if (useTeamColor) this._applyStructFx(img, shadeOwner, fxBase, c.structId);
          const once = this._checkUpgradePop(c.structId, lv, img, gx, gy);
          objs.push(img);
          const yer = this._placeYer(kampYeri(c.code, lv), gx, gy, depthBase, alpha, tint);      // büyüyen kampın meydanı taş döşenir
          if (yer) { objs.push(yer); if (once) this._yerAc(yer, kampYeri(c.code, once), objs); }
          if (collectHits) hits.push({ img, gx: Math.round(gx - 0.5), gy: Math.round(gy - 0.5), structId: c.structId });
        }
        continue;
      }

      const mat = c.code === 1 ? 'wood' : 'stone';
      const wallDef = B?.walls?.[mat];
      let kol = '';                 // komşuya uzanan sur kolları
      const bagli = (dx, dy) => { const nb = cellsMap.get(ckey(gx + dx, gy + dy)); return !!nb && nb.ownerId === c.ownerId && nb.code >= 1 && nb.code <= 6; };
      // Otomatik kapı (sunucu gt=1): hat hangi yöndeyse kapı ona dik bakar; duvarda kapı bölümü o yöndeki kolların yerini tutar
      let kapi = '';
      if (c.gate) { const x = bagli(1, 0) + bagli(-1, 0), y = bagli(0, 1) + bagli(0, -1); kapi = y > x ? 'gx' : 'gy'; if (!this._kapiHazir(c.code <= 2 ? `b_${mat}_kapi_${kapi}` : `b_kule${c.code === 5 ? 5 : ''}_kapi_${kapi}`)) kapi = ''; }
      if (wallDef) {
        for (const [arm, [dx, dy, dd]] of Object.entries(ARMS)) {
          if (bagli(dx, dy)) {
            kol += arm;
            if (kapi && c.code <= 2 && (kapi === 'gy') === (dx !== 0)) continue;
            const armImg = this._placeIsoSprite(wallDef.arms[arm], gx, gy, d + dd * 10, alpha, tint);
            if (armImg) { if (useTeamColor) this._applyStructFx(armImg, null, FX_PLAIN, c.structId); objs.push(armImg); }
          }
        }
      }
      if (c.code <= 2 && wallDef) {
        // Taş sur ayağı: düz gidişte sade payanda, uçta çatılı ayak, köşe ve kavşakta burç (çatılar sahibinin renginde)
        const duz = kol === 'pxnx' || kol === 'pyny', ad = kapi ? `b_${mat}_kapi_${kapi}` : mat === 'wood' || kol.length === 2 ? wallDef.post : duz ? 'b_stone_ara' : kol ? 'b_stone_burc' : wallDef.post;
        const post = this._placeIsoSprite(ad, gx, gy, kapi ? d + 2.6 : d, alpha, tint) ||          // kapıda ön yüz askerin önünde kalır: asker kemerin içinden çıkar
          this._placeIsoSprite(wallDef.post, gx, gy, d, alpha, tint);
        if (post) { if (useTeamColor) { const sade = !kapi && (mat === 'wood' || duz); this._applyStructFx(post, sade ? null : shadeOwner, sade ? FX_PLAIN : fxBase, c.structId); } objs.push(post); if (collectHits) hits.push({ img: post, gx, gy, structId: c.structId }); if (kapi && useTeamColor) kapiK = this._kapiKur(c, post, ad, gx, gy, kapi, d + 2.6, objs); }
      } else {
        const tDef = B?.towers?.[TIER_KIND[c.code]];
        const tk = tDef?.[c.team];
        if (tk) {
          const img = this._placeIsoSprite(tk, gx, gy, d + 1, alpha, tint);
          if (img) {
            if (useTeamColor) this._applyStructFx(img, shadeOwner, fxBase, c.structId);
            objs.push(img);
            const yer = this._placeYer(tk + '_yer', gx, gy, depthBase, alpha, tint);
            if (yer) objs.push(yer);
            if (collectHits) hits.push({ img, gx, gy, structId: c.structId });
            const gAd = `b_kule${c.code === 5 ? 5 : ''}_kapi_${kapi}`, giris = kapi && this._placeIsoSprite(gAd, gx, gy, d + 4, alpha, tint);          // 5: balkonlu kulede giriş balkonun altında kalır
            if (giris) { if (useTeamColor) this._applyStructFx(giris, shadeOwner, fxBase, c.structId); objs.push(giris); if (useTeamColor) kapiK = this._kapiKur(c, giris, gAd, gx, gy, kapi, d + 4, objs); }
          }
        }
      }
    }
    return { objs, hits, kapi: kapiK };
  },

  /**
   * Artımlı yapı eşitlemesi: yalnız DEĞİŞEN yapıların (ve duvar bağlantısı için ±1 komşu hücrelerin) görselleri
   * yeniden kurulur. Eskiden herhangi bir bina değişince tüm haritadaki yapılar, rozet yazıları ve işçiler
   * baştan oluşturuluyordu (8 krallık sürekli inşa ederken 5–10 ms'lik kare takılmaları).
   */
  _syncStructures() {
    const structs = store.structures || [];
    // Kendini onaran karakollar (sunucu sh=1): şifa parıltısı her karede bu kümeye bakar
    const sh = this._outpostSelfHeal || (this._outpostSelfHeal = new Set());
    sh.clear();
    for (const s of structs) if (s.sh) sh.add(s.id);
    if (!this._cellObjs) this._cellObjs = new Map();   // hücre anahtarı -> { sig, objs, hits }
    if (!this._structRec) this._structRec = new Map(); // yapı id -> { sig, objs, torch, workers, badges }
    this._syncStructDamage(structs);
    const zo = store.zoneOwners || [];
    // Bölge sahipliği de imzada: karakol yıkılınca o bölgedeki yapılar anında tarafsız görünüme geçer
    const isNeutral = (s) => s.code !== 99 && s.zoneId >= 0 && zo.length > 0 && zo[s.zoneId] !== s.ownerId;
    // Her pakette sorulur: yazı birleştirmek yerine tek sayıya karılır (bellek ayrılmaz)
    let sig = structs.length;
    for (const s of structs) {
      sig = Math.imul(sig ^ s.id, 16777619);
      sig = Math.imul(sig ^ (s.code * 16 + (s.level || 0) + (isNeutral(s) ? 8 : 0) + ((s.gt & 1) << 12)), 16777619);
      sig = Math.imul(sig ^ (s.gx * 4096 + s.gy), 16777619);
      sig = Math.imul(sig ^ this._ownerColorInt(s.ownerId), 16777619);
    }
    // Kare işlenmiyor (komutan gözü, gizli sekme, oradan dönüş): görseller dilimlenmez, hemen biter
    const now = this._fpAsleep || document.hidden || (this.time.now > 0 && performance.now() - this.time.now > 1500);
    if (sig === this._lastStructSig) { if (now) this._drainStructs(Infinity); return; }
    const first = this._lastStructSig === '';   // harita yeni açıldı: var olan yapılar kuruluyormuş gibi canlanmaz
    this._lastStructSig = sig;

    this.allOcc.clear();
    this.ownOcc.clear();

    const cellsMap = new Map();
    const myId = store.myPlayerId;
    const liveIds = new Set();
    const Q = this._structQ || (this._structQ = { cells: new Map(), dirty: new Set(), extras: new Map(), first: false, list: false });
    Q.cells = cellsMap; Q.first = first || (Q.first && Q.dirty.size > 0);
    Q.extras.clear(); Q.list = true;

    for (const st of structs) {
      const isMe = st.ownerId === myId;
      const team = this.hasTeamShader ? 'blue' : (isMe ? 'blue' : 'red');
      const owner = store.players[st.ownerId];
      const neutral = isNeutral(st);
      const rec = { gx: st.gx, gy: st.gy, code: st.code, level: st.level, structId: st.id, ownerId: st.ownerId, zoneId: st.zoneId };

      if (st.code === 99) {
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
          const k = ckey(st.gx + dx, st.gy + dy);
          this.allOcc.set(k, rec);
          if (isMe) this.ownOcc.set(k, rec);
        }
        cellsMap.set(ckey(st.gx, st.gy), { code: 99, team, ownerId: st.ownerId, level: st.level, structId: st.id, color: owner?.color, neutral });
      } else if (isCamp(st.code)) {
        for (const [cx, cy] of campCells(st.gx, st.gy)) {
          const k = ckey(cx, cy);
          this.allOcc.set(k, rec);
          if (isMe) this.ownOcc.set(k, rec);
        }
        cellsMap.set(ckey(st.gx + 0.5, st.gy + 0.5), { code: st.code, team, ownerId: st.ownerId, level: st.level, structId: st.id, color: owner?.color, neutral });
      } else {
        const k = ckey(st.gx, st.gy);
        this.allOcc.set(k, rec);
        if (isMe) this.ownOcc.set(k, rec);
        cellsMap.set(k, { code: st.code, team, ownerId: st.ownerId, level: st.level, structId: st.id, color: owner?.color, neutral, gate: st.gt & 1 });
      }

      // Yapıya bağlı ek görseller (meşale, işçi, seviye rozeti): yalnız bu yapının imzası değişirse yeniden kur
      liveIds.add(st.id);
      const ssig = `${st.code}:${st.level}:${st.gx},${st.gy}:${st.ownerId}:${owner?.color || ''}:${team}:${neutral ? 'n' : ''}`;
      const prevEx = this._structRec.get(st.id);
      if (!prevEx || prevEx.sig !== ssig) Q.extras.set(st.id, { st, team, neutral, sig: ssig });
    }
    for (const [id, ex] of this._structRec) {
      if (liveIds.has(id)) continue;
      this._destroyStructExtras(ex); this._structRec.delete(id);
      this._dmgStage.get(id)?.smoke?.destroy(); this._dmgStage.delete(id);
    }

    // Hücre görselleri: değişen hücreler + ±1 komşuları (duvar bağlantı parçaları komşuya bakar).
    // Önceki değişiklikten kurulmayı bekleyen hücreler listede kalır.
    for (const [k, c] of cellsMap) {
      const prev = this._cellObjs.get(k);
      if (!prev || prev.sig !== cellSig(c)) this._markCells(k);
    }
    for (const [k, prev] of this._cellObjs) {
      if (cellsMap.has(k)) continue;
      this._markCells(k);
      this._fallStructure(prev);          // yıkılan yapı yok olmaz, çöker
      this._cellObjs.delete(k);
    }
    this._cellsCache = cellsMap;
    this._cevreIste();

    if (!this._structTick) {
      this._structTick = () => this._drainStructs(SLICE_MS);
      this.events.on('preupdate', this._structTick);
      this.events.once('shutdown', () => { this.events.off('preupdate', this._structTick); this._structTick = null; });
    }
    this._drainStructs(now ? Infinity : SLICE_MS);
    if (this.gridVisible) this._redrawGrid();
    this.syncDemolishVisuals();
  },

  /** k hücresi ve komşuları yeniden kurulacak */
  _markCells(k) {
    const { cells, dirty } = this._structQ, i = k.indexOf(','), gx = +k.slice(0, i), gy = +k.slice(i + 1);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const nk = ckey(gx + dx, gy + dy);
      if (cells.has(nk)) dirty.add(nk);
    }
  },

  /** Bekleyen yapı görsellerini kur: ms dolunca kalanı sonraki kareye bırakır, ekranda görünenler önce gelir */
  _drainStructs(ms) {
    const Q = this._structQ;
    if (!Q || (!Q.dirty.size && !Q.extras.size && !Q.list)) return;
    Q.list = false;
    const end = performance.now() + ms, v = this.cameras.main.worldView, whole = ms === Infinity;
    let left = true;
    // Önce ekrandakiler (pass 0), sonra ötekiler
    for (let pass = whole ? 1 : 0; pass < 2 && left; pass++) {
      for (const k of Q.dirty) {
        const c = Q.cells.get(k);
        if (pass === 0 && c && !seen(v, k)) continue;
        Q.dirty.delete(k);
        const prev = this._cellObjs.get(k);
        if (prev) { for (const o of prev.objs) o.destroy(); this._cellObjs.delete(k); }
        if (c) {
          const res = this._composeStructures(Q.cells, { onlyKeys: [k], depthBase: 1000, alpha: 1, collectHits: true });
          const K = res.kapi, eski = prev?.kapi;
          if (K && eski && eski.ad === K.ad) { K.acik = eski.acik; K.son = eski.son; }       // komşusu değişti: kapı kaldığı yerden sürer
          this._cellObjs.set(k, { sig: cellSig(c), objs: res.objs, hits: res.hits, kapi: K });
          if (!seen(v, k)) for (const o of res.objs) o.setVisible(false);
          if (!prev && !Q.first && !whole) this._riseStructure(res.objs);
          else if (K && prev && !eski && !Q.first && !whole) this._riseStructure([K.img]);      // hat kapandı, kapı kuruldu
        }
        if (performance.now() > end) { left = false; break; }
      }
      if (left) for (const [id, e] of Q.extras) {
        if (pass === 0 && !seen(v, ckey(e.st.gx, e.st.gy))) continue;
        Q.extras.delete(id);
        this._buildStructExtras(e);
        if (performance.now() > end) { left = false; break; }
      }
    }
    // Düz listeler (görünürlük ayıklaması, isabet testi, meşale titreşimi) kayıtlardan yeniden toplanır
    const objs = [], badges = [], workers = [], torch = [], hits = [], kapilar = [];
    for (const ex of this._structRec.values()) {
      for (const o of ex.objs) objs.push(o);
      for (const b of ex.badges) badges.push(b);
      for (const w of ex.workers) workers.push(w);
      for (const t of ex.torch) torch.push(t);
    }
    for (const d of this._dmgStage.values()) if (d.smoke) objs.push(d.smoke);
    for (const ce of this._cellObjs.values()) {
      for (const o of ce.objs) objs.push(o);
      for (const h of ce.hits) hits.push(h);
      if (ce.kapi) { kapilar.push(ce.kapi); for (const t of ce.kapi.torch) torch.push(t); }
    }
    this.structObjs = objs;
    this.structBadges = badges;
    this.structWorkers = workers;
    if (this._susTorch) torch.push(...this._susTorch);          // çapulcu ocakları (yerlesim.js)
    this.torchGlows = torch;
    this._kapilar = kapilar;
    this.allHits = hits;
    this.ownHits = hits.filter((h) => !!this.ownOcc.get(ckey(h.gx, h.gy)));
  },

  /**
   * Otomatik kapının canlı parçaları: gece meşale ışığı ve şafak ışığı katmanı (resmin üstüne eklenir), iki meşalenin alevi, önündeki ışık havuzu.
   * Sahipsiz yapıda ateş yanmaz.
   */
  _kapiKur(c, img, ad, gx, gy, yon, der, objs) {
    const p = iso(gx, gy), K = { ad, gx, gy, x: p.x, y: p.y, owner: c.ownerId, img, isik: null, safak: null, acik: 0, kare: 0, son: -1e9, torch: [], faz: Math.random() * 10, guc: c.code > 2 ? 0.74 : 0.92 };      // kulede kapı gölgede: ışık daha yakından vurur
    if (c.neutral) return K;
    for (const e of ['isik', 'safak']) {
      const o = this._placeIsoSprite(`${ad}_${e}`, gx, gy, der + 0.1, 0);
      if (o) { o.setBlendMode(Phaser.BlendModes.ADD); K[e] = o; objs.push(o); }
    }
    const ates = store.manifest?.bina?.[ad]?.ates;
    if (ates && this.textures.exists('dn_torch') && this.textures.exists('torch_glow')) {
      const on = yon === 'gx' ? iso(gx + 1, gy) : iso(gx, gy + 1);
      ates.forEach(([tx, ty], i) => {
        const alev = this.add.image(p.x + tx, p.y + ty + 2, 'dn_torch', ALEV0).setOrigin(0.5, 0.98).setScale(0.36).setDepth(der + 0.2);
        const hale = this.add.image(p.x + tx, p.y + ty - 6, 'torch_glow').setBlendMode(Phaser.BlendModes.ADD).setScale(0.24).setAlpha(0.3).setDepth(der + 0.3);
        alev._ince = hale._ince = true; objs.push(alev, hale);
        K.torch.push({ spr: hale, torch: alev, baseScale: 0.24, phase: K.faz + i * 2.3, small: true, frame0: i * 3, pool: i ? null : { x: on.x, y: on.y, r: 470 }, top: { x: p.x + tx, y: p.y + ty } });
      });
    }
    return K;
  },

  /** Kapılar: sahibinin tarafından yürüyen asker yaklaşınca kanatlar açılır, geçince kapanır; ışık katmanları gece ve mevsimle solar */
  _kapiAdim(time, dtSec) {
    const L = this._kapilar;
    if (!L?.length || this._fpAsleep) return;
    if (time - (this._kapiBakti || 0) > KAPI_BAK) {
      this._kapiBakti = time;
      const P = store.players, takim = (id) => P?.[id]?.teamId ?? id;
      for (const u of this.unitSprites.values()) {
        const mx = u.curX - (u._kpx ?? u.curX), my = u.curY - (u._kpy ?? u.curY);
        u._kpx = u.curX; u._kpy = u.curY;
        if (u.hp <= 0 || mx * mx + my * my < 4) continue;             // duran asker kapıyı açık tutmaz
        for (let i = 0; i < L.length; i++) {
          const K = L[i], a = (u.curX - K.x) / TW2, b = (u.curY - K.y) / TH2;         // hücre köşegeni
          if (a * a + b * b < 2 * KAPI_R * KAPI_R && takim(u.ownerId) === takim(K.owner)) K.son = time;
        }
      }
    }
    // Yağmurlu ve kapalı havada da meşale ışığı duvara düşer
    const dn = this.dayNight, gece = Math.max(this._torchNightBoost || 0, 0.45 * Math.min(1, dn?.gloom || 0), 0.38 * Math.min(1, dn?.over || 0)), mev = store.season || 'spring', p = Number(store.seasonProgress) || 0, [ton, guc] = KAPI_ISIK[mev] || KAPI_ISIK.spring;
    const safak = Math.max(0.40 * (dn?.dusk || 0), mev === 'spring' ? 0.42 * (1 - yumusak(Math.min(1, p / 0.22))) : 0);       // baharın ilk ışığı + gecenin iki ucu
    for (let i = 0; i < L.length; i++) {
      const K = L[i];
      if (!K.img.scene) continue;
      const ac = time - K.son < KAPI_TUT;
      K.acik = Phaser.Math.Clamp(K.acik + (ac ? dtSec / KAPI_AC : -dtSec / KAPI_KAPAT), 0, 1);
      const son = (store.manifest.sprites[K.ad]?.kare || 1) - 1, kare = Math.round(yumusak(K.acik) * son);
      if (kare !== K.kare || K.img.frame.name === '__BASE') {
        K.kare = kare;
        K.img.setFrame(kare, false, false); K.isik?.setFrame(kare, false, false); K.safak?.setFrame(kare, false, false);
      }
      if (K.isik) {
        const a = gece > 0.004 ? gece * guc * (1 - 0.28 * (dn?.dusk || 0)) * K.guc * (0.90 + 0.07 * Math.sin(time * 0.0083 + K.faz) + 0.05 * Math.sin(time * 0.021 + K.faz * 3)) : 0;
        if (a || K.isik.alpha) K.isik.setAlpha(a);
        if (a && K.ton !== ton) { K.ton = ton; K.isik.setTint(ton); }
      }
      if (K.safak && (safak > 0.004 || K.safak.alpha)) K.safak.setAlpha(safak > 0.004 ? safak : 0);
    }
  },

  /** Yeni yapı kurulurken kısaca yükselir (yalnız ekranda görünen, taktik yakınlıkta) */
  _riseStructure(objs) {
    const cam = this.cameras.main, v = cam.worldView;
    if (cam.zoom < 0.2) return;
    for (const o of objs) {
      if (!o.scaleY || o.x < v.x || o.x > v.right || o.y < v.y || o.y > v.bottom + 200) continue;
      const sy = o.scaleY, al = o.alpha;
      o.setScale(o.scaleX, sy * 0.55).setAlpha(al * 0.35);
      this.tweens.add({ targets: o, scaleY: sy, alpha: al, duration: 220, ease: 'Cubic.easeOut' });
    }
  },

  /** Yıkılan yapının görselleri çökerek söner; ekranda değilse hemen kalkar */
  _fallStructure(cell) {
    const cam = this.cameras.main, v = cam.worldView, live = this._falling || (this._falling = new Set());
    for (const o of cell.objs) {
      if (this._fpAsleep || cam.zoom < 0.2 || live.size >= FALL_MAX || !o.visible || !o.scaleY || o.x < v.x - 100 || o.x > v.right + 100 || o.y < v.y - 100 || o.y > v.bottom + 200) { o.destroy(); continue; }
      this.tweens.killTweensOf(o);
      live.add(o);
      this.tweens.add({
        targets: o, scaleY: o.scaleY * 0.3, alpha: 0, duration: FALL_MS, ease: 'Quad.easeIn',
        onComplete: () => { live.delete(o); if (o.scene) o.destroy(); },
      });
    }
  },

  /** Bir yapının meşale, işçi ve seviye rozeti */
  _buildStructExtras({ st, team, neutral, sig }) {
    const old = this._structRec.get(st.id);
    if (old) this._destroyStructExtras(old);
    const ex = { sig, objs: [], torch: [], workers: [], badges: [] };
    this._structRec.set(st.id, ex);

    const p = isCamp(st.code) ? iso(st.gx + 0.5, st.gy + 0.5) : iso(st.gx, st.gy);
    const baseD = 1000 + ((isCamp(st.code) ? st.gx + st.gy + 1 : st.gx + st.gy) * 10);

    // Yapının kendi ateşleri (meşale, mangal, çanak): yerleri modelden gelir (manifest.bina), üstlerine canlı alev ve küçük hale oturur.
    // Işık havuzu yapı başına TEK kaynak olarak dibe düşer (daynight.js, kümelenir; beyaza yanmaz). Sahipsiz yapıda ateş yanmaz.
    const sLv = st.level || 1, kale = st.code === 99, kuleler = st.code >= 3 && st.code <= 6, glowVar = this.textures.exists('torch_glow');
    if (!neutral && (kale || kuleler || isCamp(st.code)) && glowVar && this.textures.exists('dn_torch')) {
      const o = this._yapiOlcu(st.code, sLv);
      o.ates.forEach(([tx, ty, boy], ti) => {
        const buyuk = st.code === 4 ? 1.15 : isCamp(st.code) && boy ? Math.min(1.5, boy * 2.6) : 0.42;       // boy: mangal ve ocağın alevi (m)
        const alev = this.add.image(p.x + tx, p.y + ty + 2, 'dn_torch', ALEV0).setOrigin(0.5, 0.98).setScale(buyuk).setDepth(baseD + 4.2);
        const glow = this.add.image(p.x + tx, p.y + ty - 18 * buyuk, 'torch_glow').setBlendMode(Phaser.BlendModes.ADD).setScale(buyuk * 0.72).setAlpha(0.35).setDepth(baseD + 4.3);
        alev._ince = glow._ince = true;
        ex.objs.push(alev, glow);
        ex.torch.push({ spr: glow, torch: alev, baseScale: buyuk * 0.72, phase: Math.random() * 10, small: true, frame0: ti * 3, pool: ti === 0 ? { x: p.x, y: p.y + 10, r: kale ? 760 : 560 } : null, top: { x: p.x + tx, y: p.y + ty - 8 } });
      });
      if (!o.ates.length) {        // ateşi olmayan yapı: pencerelerinin sıcak ışığı dibine düşer
        const glow = this.add.image(p.x, p.y - o.govde * 0.55, 'torch_glow').setBlendMode(Phaser.BlendModes.ADD).setScale(0.30).setAlpha(0.3).setDepth(baseD + 4.3);
        glow._ince = true; ex.objs.push(glow);
        ex.torch.push({ spr: glow, torch: null, baseScale: 0.30, phase: Math.random() * 10, small: true, frame0: 0, pool: { x: p.x, y: p.y + 6, r: 560 }, top: null });
      }
    }
    // Sınır Karakolu = şifa sancağı: halka yerine sıcak altın ışık. Zeminde yumuşak ışık havuzu + güneş armasında
    // nefes alır gibi parıltı; karakol kendini onarırken (sh) ikisi de belirgin biçimde güçlenir.
    if (st.code === 17 && !neutral && this.textures.exists('torch_glow')) {
      const lvS = 1 + ((st.level || 1) - 1) * 0.025;
      const pool = this.add.image(p.x, p.y + 2, 'torch_glow')
        .setBlendMode(Phaser.BlendModes.ADD).setScale(2.8 * lvS, 1.4 * lvS).setAlpha(0.3).setDepth(baseD - 1);
      const emb = this.add.image(p.x, p.y - this._yapiOlcu(17, st.level).tepe * 0.70, 'torch_glow')
        .setBlendMode(Phaser.BlendModes.ADD).setScale(0.95 * lvS).setAlpha(0.35).setDepth(baseD + 4);
      ex.objs.push(pool, emb);
      const ph = Math.random() * 10;
      ex.torch.push({ spr: pool, baseScaleX: pool.scaleX, baseScaleY: pool.scaleY, phase: ph, heal: 'pool', structId: st.id });
      ex.torch.push({ spr: emb, baseScale: emb.scale, phase: ph, heal: 'emb', structId: st.id });
    }

    if (!neutral && (st.code === 13 || st.code === 14 || st.code === 16) && store.manifest?.units) { // tarafsız bölgede işçi çalışmaz
      const uKey = `${st.code === 14 ? 'cook' : 'miner'}_${team}`;
      const um = store.manifest.units[uKey];
      if (um && this.textures.exists('u_' + uKey)) {
        const [ix, iy] = ISCI_YER[st.code], wp = iso(st.gx + 0.5 + ix, st.gy + 0.5 + iy);
        const worker = this.add.sprite(wp.x, wp.y, 'u_' + uKey, UnitArt.firstFrame(uKey))
          .setOrigin(um.ax / um.fw, um.ay / um.fh).setScale(1 / (um.k || 1.8)).setDepth(baseD + 5);
        if (this.hasTeamShader) this._applyFx(worker, st.ownerId, FX_UNIT + 0.5);
        else if (st.code === 16) worker.setTint(0xe8d0a8);
        const animKey = UnitArt.key(uKey, 'work', 'front') || UnitArt.key(uKey, 'idle', 'front');
        if (animKey) worker.play(animKey);
        ex.workers.push(worker);
      }
    }

    // Yükseltilmiş tüm yapılar (Kale, Kışlalar, Maden/Aşçı/Oduncu, İzci, Karakol · Sv.2..Sv.5) üzerinde zarif seviye rozeti
    if ((st.code === 99 || isCamp(st.code)) && (st.level || 1) >= 2) {
      // Can çubuğunun (scene.js) hemen üstünde durur: hasarlı yapıda ikisi üst üste binmez
      const yOff = -this._yapiOlcu(st.code, st.level).tepe - (st.code === 99 ? 24 : 16);
      const badge = this.add.image(p.x, p.y + yOff, this._levelBadge(this._ownerColorInt(neutral ? NEUTRAL_OWNER : st.ownerId), st.level))
        .setDepth(baseD + 12).setScale((this._badgeK || 1) / 2);
      badge.type = 'StructBadge';          // arayüz işareti: gece tonu (daynight → Image/Sprite) uygulanmaz
      ex.badges.push(badge);
    }

    // Görünürlük bir sonraki LOD hesabını beklemesin: ekran dışında ya da uzak bakışta bir an görünüp kaybolmasın
    const cam = this.cameras.main, z = cam.zoom, vis = seen(cam.worldView, ckey(st.gx, st.gy)), q = this.power?.q, ince = z >= (q?.detayZoom ?? 0);
    for (const o of ex.objs) if (!vis || (o._ince && !ince)) o.setVisible(false);
    if (!vis || z < (q?.birimZoom ?? 0.11)) for (const w of ex.workers) w.setVisible(false);
    if (!vis || z < 0.17) for (const b of ex.badges) b.setVisible(false);
  },

  /** Seviye rozeti (renk + seviye başına bir doku, 2 kat çözünürlük): rozet başına yazı tuvali kurulmaz */
  _levelBadge(col, level) {
    const key = `sbadge_${col.toString(16)}_${level}`;
    if (this.textures.exists(key)) return key;
    const c = document.createElement('canvas'); c.width = 96; c.height = 48;
    const g = c.getContext('2d', TUVAL), top = level >= 5;
    const box = (x, y, w, h, rad) => { g.beginPath(); g.roundRect(x, y, w, h, rad); };
    g.scale(2, 2);
    g.fillStyle = 'rgba(9,17,26,0.9)'; box(2, 2, 44, 20, 4); g.fill();
    g.fillStyle = `#${col.toString(16).padStart(6, '0')}`; g.globalAlpha = 0.96; box(4, 4, 4, 16, 2); g.fill();
    g.globalAlpha = 0.95; g.strokeStyle = top ? '#ffe082' : '#e5c168'; g.lineWidth = 1.5; box(2, 2, 44, 20, 4); g.stroke();
    g.globalAlpha = 1; g.fillStyle = top ? '#ffe896' : '#fef0c7'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = "800 12.5px 'Alegreya Sans', system-ui, sans-serif";
    g.fillText(`Sv.${level}`, 27, 12.5);
    this.textures.addCanvas(key, c);
    return key;
  },

  _destroyStructExtras(ex) {
    for (const o of ex.objs) o.destroy();
    for (const w of ex.workers) w.destroy();
    for (const b of ex.badges) b.destroy();
  },

  /** Kurt inleri: kaya mağara (kurt_in) ya da çökmüş hâli, dibindeki çiğnenmiş toprak ve sınır totemleri */
  _syncWolfDens() {
    const dens = store.wolfDens || [];
    const tick = this._denTick = (this._denTick || 0) + 1;
    let degisti = false;
    for (const den of dens) {
      const ad = den.dead ? 'kurt_in_yikik' : 'kurt_in';
      if (!this.textures.exists(ad)) continue;
      const wx = den.wx * WORLD_SCALE, wy = den.wy * WORLD_SCALE;
      // Karakol bölge ortasına, yani yıkılan inin yerine kurulur: harabe kalkar, çiğnenmiş toprak kalır
      const key = den.dead && this._inUstu?.has(den.z) ? ad + '|' : ad;
      let rec = this.wolfDenSprites.get(den.z);
      if (rec && (rec.wx !== wx || rec.wy !== wy)) { this._denSil(rec); rec = null; }
      if (!rec) {
        rec = { zoneId: den.z, seen: tick, wx, wy, key: '', img: null, yer: null, dead: !!den.dead, totems: this._makeDenTotems(den.z, wx, wy) };
        this.wolfDenSprites.set(den.z, rec);
        degisti = true;
      }
      rec.seen = tick;
      if (rec.key !== key) {
        rec.img?.destroy(); rec.yer?.destroy();
        rec.key = key; rec.dead = !!den.dead;
        rec.img = key === ad ? this._placeSprite(ad, wx, wy, 1000 + (wy / TH2) * 10 + 1) : null;
        rec.yer = this._placeSprite(ad + '_yer', wx, wy, YER_DERIN + 0.5);
        if (rec.yer) this._applyFx(rec.yer, null, FX_ZEMIN);
        // Yıkılan inin sınır totemleri devrilir (gizlenir)
        for (const t of rec.totems) t.setVisible(!rec.dead);
      }
      this._denLook(rec.img, 0xffffff, den);
    }
    for (const rec of this.wolfDenSprites.values()) {
      if (rec.seen === tick) continue;
      this._denSil(rec);
      degisti = true;
    }
    if (degisti) this._cevreIste();
  },

  _denSil(rec) {
    rec.img?.destroy(); rec.yer?.destroy();
    for (const t of rec.totems) t.destroy();
    this.wolfDenSprites.delete(rec.zoneId);
  },

  /** İn: takım rengi yok; kenar, gölge ve hasar basamağı yapılarla ortak */
  _denLook(img, tint, den) {
    if (!img) return;
    if (!this.hasTeamShader) { img.setTint(tint); return; }
    const f = den.dead || !den.mhp ? 1 : den.hp / den.mhp;
    const code = FX_PLAIN + (f < 0.33 ? 2 : f < 0.66 ? 1 : 0) + 0.25;
    if (img._fxCode === code && img.tintTopLeft === tint) return;
    img._fxCode = code;
    img.setPipeline('TeamColor').setTint(tint);
    img.tintFill = code;
  },

  /** Kurt bölgesi sınır totemleri: inin çevresinde, aynı bölgede kalan 3 sabit noktaya kafatası totemi diker */
  _makeDenTotems(zoneId, wx, wy) {
    if (!store.manifest?.cevre?.f?.k_totem || !this.textures.exists('cevre')) return [];
    const out = [];
    const seedA = (zoneId * 2.399) % (Math.PI * 2);
    for (let i = 0; i < 3; i++) {
      const a = seedA + i * (Math.PI * 2 / 3);
      for (const rr of [240, 190, 150]) {
        const tx = wx + Math.cos(a) * rr;
        const ty = wy + Math.sin(a) * rr * ISO_ELLIPSE;
        if (this.hitTestZone(tx, ty) !== zoneId || this._isTerrainBlocked(tx, ty)) continue;
        const img = this._cevreResim('k_totem', tx, ty, 1000 + (ty / TH2) * 10 + 1, i % 2 === 1);
        this._applyFx(img, null, FX_YER);
        out.push(img);
        break;
      }
    }
    return out;
  },

  /** Oyuncunun kendi Kurt Kapanları (yalnız sahibi görür): kurulu / kapanmış sprite */
  _syncTraps() {
    const me = store.players?.[store.myPlayerId];
    const traps = (store.mode === 'playing' && Array.isArray(me?.traps)) ? me.traps : [];
    if ((!traps.length && !this.trapSprites.size) || !this.textures.exists('kurt_kapan')) return;
    const tick = this._trapTick = (this._trapTick || 0) + 1;
    for (const t of traps) {
      const wx = t.wx * WORLD_SCALE, wy = t.wy * WORLD_SCALE;
      const key = t.armed ? 'kurt_kapan' : 'kurt_kapan_kapali';
      let rec = this.trapSprites.get(t.id);
      if (!rec) {
        const img = this._placeSprite(key, wx, wy, 1000 + (wy / TH2) * 10);
        if (!img) continue;
        this._applyFx(img, null, FX_YER);
        rec = { id: t.id, seen: tick, img, key, wx, wy };
        this.trapSprites.set(t.id, rec);
      } else if (rec.key !== key) {
        this._kapanKapat(rec, key);
      }
      rec.seen = tick;
      // Kurulu kapan yaprak altında yarı gizli; kapanmış kapan tam görünür
      rec.img.setAlpha(t.armed ? 0.82 : 1.0);
    }
    for (const rec of this.trapSprites.values()) {
      if (rec.seen !== tick) { rec.img.destroy(); this.trapSprites.delete(rec.id); }
    }
  },

  _kapanKapat(rec, key = 'kurt_kapan_kapali') {
    const m = store.manifest?.sprites?.[key];
    if (!m || !this.textures.exists(key)) return;
    rec.key = key;
    rec.img.setTexture(key).setOrigin(m.ax / m.w, m.ay / m.h);
  },

  /** Yükseltilmekte olan dost yapıların üzerinde kalan süre (N sn) ve ilerleme çubuğu rozeti */
  _updateUpgradeBadges(camZoom, time) {
    if (!this.upgradeBadges) this.upgradeBadges = [];
    // Kademe rozeti orta uzaklıkta küçülüp okunmaz olmasın
    const bk = Math.round(Phaser.Math.Clamp(0.62 / Math.max(0.1, camZoom), 1, 1.9) * 10) / 10;
    if (bk !== this._badgeK) { this._badgeK = bk; for (const b of this.structBadges) b.setScale(bk / 2); }
    if (store.mode !== 'playing' || camZoom < 0.16) {
      for (const ub of this.upgradeBadges) ub.cont.setVisible(false);
      return;
    }
    const nowPerf = performance.now();
    const ts = Math.max(0.1, store.timeScale || 1);
    const badgeScale = Phaser.Math.Clamp(0.92 / Math.max(0.24, camZoom), 0.95, 2.2);
    let used = 0;
    const structs = store.structures || [];
    for (let i = 0; i < structs.length && used < 12; i++) {
      const st = structs[i];
      if (st.ownerId !== store.myPlayerId || !st.ug || !(st.hp > 0)) continue;
      const ub = this.upgradeBadges[used++] || this._newUpgradeBadge();
      const left = typeof st.ugEnd === 'number'
        ? Math.max(0, (st.ugEnd - nowPerf) / 1000)
        : Math.max(0, Number(st.ug[1]) || 0);
      const total = Math.max(1, Number(st.ug[2]) || 1) / ts;
      const frac = Phaser.Math.Clamp(1 - left / total, 0, 1);
      const sec = Math.ceil(left);
      if (ub.sec !== sec) { ub.sec = sec; ub.txt.setText(`${sec} sn`); }

      const p = isCamp(st.code) ? iso(st.gx + 0.5, st.gy + 0.5) : iso(st.gx, st.gy);
      const yOff = (st.code === 99 ? 172 + Math.max(0, st.level - 3) * 8 : isCamp(st.code) ? this._yapiOlcu(st.code, st.level).tepe + 30 : 98)
        + (st.level >= 2 && (st.code === 99 || isCamp(st.code)) ? 11 * (this._badgeK || 1) : 0) + 4 * badgeScale;
      ub.cont.setPosition(p.x, p.y - yOff).setScale(badgeScale).setVisible(true);

      // Çerçeve ve çubuk yalnız çubuk yarım piksel ilerleyince yeniden çizilir
      const w = 56, h = 22, step = Math.round(frac * (w - 10) * 2);
      if (ub.step === step) continue;
      ub.step = step;
      ub.bg.clear();
      ub.bg.fillStyle(0x050a10, 0.58).fillRoundedRect(-w / 2 + 1, -h / 2 + 1.8, w, h, 5);
      ub.bg.fillStyle(0x0c1622, 0.94).fillRoundedRect(-w / 2, -h / 2, w, h, 5);
      ub.bg.lineStyle(1.3, 0xe5c168, 0.90).strokeRoundedRect(-w / 2, -h / 2, w, h, 5);
      // Alt ilerleme çubuğu
      const barW = w - 10, barH = 3.5;
      const bx = -barW / 2, by = h / 2 - 5.5;
      ub.bg.fillStyle(0x1e293b, 0.95).fillRoundedRect(bx, by, barW, barH, 1.5);
      ub.bg.fillStyle(0xf5c85c, 0.98).fillRoundedRect(bx, by, Math.max(2, barW * frac), barH, 1.5);
    }
    for (let i = used; i < this.upgradeBadges.length; i++) this.upgradeBadges[i].cont.setVisible(false);
  },

  _newUpgradeBadge() {
    const bg = this.add.graphics();
    const txt = this.add.text(0, -3.5, '', {
      fontFamily: 'Manrope, -apple-system, sans-serif',
      fontSize: '11px',
      fontStyle: '800',
      color: '#fde68a',
    }).setOrigin(0.5);
    const ub = { cont: this.add.container(0, 0, [bg, txt]).setDepth(8895).setVisible(false), bg, txt, step: -1, sec: -1 };
    this.upgradeBadges.push(ub);
    return ub;
  },
};
