// Yapıların çizimi: kale, kule, kamp, duvar, kurt ini, tuzak ve yükseltme rozetleri. BlitzScene'in parçası: buradaki "this" sahnedir (scene.js birleştirir).
import { store } from '../store.js';
import { UnitArt } from '../unitfx.js';
import { iso, TH2 } from '../iso.js';
import {
  WORLD_SCALE, ISO_ELLIPSE, DEN_SCALE, ARMS, TIER_KIND, TOWER_TORCH_MOUNTS, CAMP_KIND, isCamp, campCells, ckey, NEUTRAL_OWNER,
  hexToInt, FX_UNIT, FX_STRUCT, FX_ABANDONED, FX_PLAIN, FX_WILD,
} from './base.js';

export default {
  /** Uzun sancaklı karakolun mızrak ucunun zeminden ekran yüksekliği (rozet / can çubuğu sancağın üstüne oturur) */
  _outpostTopY(lv) {
    const L = Math.min(5, Math.max(1, lv || 1));
    const poleH = [3.90, 4.20, 4.55, 4.85, 5.20][L - 1];
    return (poleH + 0.62) * 21.3 * 1.3 * (1 + (L - 1) * 0.025);
  },

  /** Tüm oyuncuların gördüğü ortak kanonik krallık rengi (0xRRGGBB) */
  _ownerColorInt(ownerId) {
    if (!ownerId || ownerId === 'wild') return 0xd97706;
    if (ownerId === NEUTRAL_OWNER) return 0x8c8a82; // tarafsız bölgede sahipsiz kalan yapı: soluk gri
    const p = store.players?.[ownerId];
    if (p?.color) return hexToInt(p.color);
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
      const g = c.getContext('2d');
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
        const up = st.code === 99 ? 112 : st.code === 17 ? 26 : camp ? 62 : 80;
        rec.smoke = this._smokeSprite(p.x + (st.code === 99 ? 22 : camp ? 8 : 0), p.y - up, st.code === 99 ? 1.6 : camp ? 1.1 : 0.9, 1000 + (st.gx + st.gy + half * 2) * 10 + 6);
        this.structObjs.push(rec.smoke);
      } else if (stage < 2 && rec.smoke) {
        const i = this.structObjs.indexOf(rec.smoke);
        if (i >= 0) this.structObjs.splice(i, 1);
        rec.smoke.destroy(); rec.smoke = null;
      }
    }
  },

  _checkUpgradePop(structId, lv, img, gx, gy) {
    if (!structId || !img) return;
    if (!this._structLvMap) this._structLvMap = new Map();
    const prev = this._structLvMap.get(structId);
    this._structLvMap.set(structId, lv);
    if (prev === undefined || lv <= prev || this._fpAsleep) return;
    // Yükseltme dönüşüm efekti: yumuşak scale pop + altın ışık halesi + kıvılcım partikülleri!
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
    const ring = this.add.circle(p.x, p.y - 6, 18, 0xf6c95e, 0.22).setStrokeStyle(3, 0xffe48f, 0.95).setDepth(img.depth + 5);
    this.tweens.add({
      targets: ring,
      scaleX: 3.1,
      scaleY: 2.0,
      alpha: 0,
      duration: 520,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + Math.random() * 0.35;
      const dist = 26 + Math.random() * 30;
      const sp = this.add.circle(p.x, p.y - 14, 3.2, i % 2 ? 0xffe89c : 0xf5b83d, 0.95).setDepth(img.depth + 6);
      this.tweens.add({
        targets: sp,
        x: p.x + Math.cos(ang) * dist,
        y: p.y - 26 - Math.random() * 28 + Math.sin(ang) * dist * 0.5,
        alpha: 0,
        scale: 0.2,
        duration: 480 + Math.random() * 180,
        ease: 'Quad.easeOut',
        onComplete: () => sp.destroy(),
      });
    }
  },

  _placeIsoSprite(name, gx, gy, depth, alpha = 1, tint = null) {
    const M = store.manifest?.sprites;
    const s = M?.[name];
    if (!s || !this.textures.exists(name)) return null;
    const p = iso(gx, gy);
    const img = this.add.image(p.x, p.y, name)
      .setOrigin(s.ax / s.w, s.ay / s.h)
      .setScale(1 / (s.k || 2))
      .setDepth(depth)
      .setAlpha(alpha);
    if (tint !== null) img.setTint(tint);
    return img;
  },

  _composeStructures(cellsMap, { onlyKeys = null, depthBase = 1000, alpha = 1, tint = null, collectHits = false } = {}) {
    const B = store.manifest?.barriers;
    const C = store.manifest?.camps;
    const objs = [];
    const hits = [];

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
          this._checkUpgradePop(c.structId, cLv, img, gx, gy);
          objs.push(img);
          if (collectHits) hits.push({ img, gx, gy, structId: c.structId });
        }
        continue;
      }

      if (isCamp(c.code)) {
        const kind = CAMP_KIND[c.code];
        const lv = Math.min(5, Math.max(1, c.level || 1));
        const lumberKey = lv >= 2 && this.textures.exists(`bs_c_lumber_lv${lv}`) ? `bs_c_lumber_lv${lv}` : 'bs_c_lumber';
        const outpostKey = lv >= 2 && this.textures.exists(`bs_outpost_frontier_lv${lv}`) ? `bs_outpost_frontier_lv${lv}` : 'bs_outpost_frontier';

        if (c.code === 16 && this.textures.exists(lumberKey)) {
          const p = iso(gx, gy);
          const baseSc = lv >= 5 ? 0.30 : lv >= 4 ? 0.31 : 0.32;
          const lm = store.manifest?.blitz_structures?.[lumberKey.slice(3)];   // zemin çapası: kulübe hücrenin ortasında, komutan gözündekiyle aynı yerde
          const img = this.add.image(p.x, p.y + (lm?.ax ? 0 : 8), lumberKey).setOrigin(lm?.ax ? lm.ax / lm.w : 0.5, lm?.ay ? lm.ay / lm.h : 0.68).setScale(baseSc * (1 + (lv - 1) * 0.025)).setDepth(d + 2).setAlpha(alpha);
          if (tint !== null) img.setTint(tint);
          else if (useTeamColor) this._applyStructFx(img, shadeOwner, fxBase, c.structId);
          this._checkUpgradePop(c.structId, lv, img, gx, gy);
          objs.push(img);
          if (collectHits) hits.push({ img, gx: Math.round(gx - 0.5), gy: Math.round(gy - 0.5), structId: c.structId });
        } else if (c.code === 17 && this.textures.exists(outpostKey)) {
          const p = iso(gx, gy);
          // Uzun sancaklı render: görsel kare ve sancak boyu kademeye göre değişir; manifestteki zemin çapası (ax/ay)
          // ve ölçek (k) kullanılır → kaide her kademede 2×2 kampın tam ortasına, aynı dünya ölçeğinde oturur.
          const om = store.manifest?.blitz_structures?.[outpostKey.slice(3)];
          let img;
          if (om?.k && Number.isFinite(om.ax) && Number.isFinite(om.ay)) {
            const sc = (0.32 * 1.3845 * 1.3) * (1 + (lv - 1) * 0.025) / om.k; // eski karakoldan %30 iri: sancak uzaktan okunur
            img = this.add.image(p.x, p.y, outpostKey).setOrigin(om.ax / om.w, om.ay / om.h).setScale(sc).setDepth(d + 2).setAlpha(alpha);
          } else {
            const baseSc = lv >= 5 ? 0.31 : lv >= 4 ? 0.315 : 0.32;
            img = this.add.image(p.x, p.y + 8, outpostKey).setOrigin(0.5, 0.68).setScale(baseSc * (1 + (lv - 1) * 0.025)).setDepth(d + 2).setAlpha(alpha);
          }
          if (tint !== null) img.setTint(tint);
          else if (useTeamColor) this._applyStructFx(img, shadeOwner, fxBase, c.structId);
          this._checkUpgradePop(c.structId, lv, img, gx, gy);
          objs.push(img);
          if (collectHits) hits.push({ img, gx: Math.round(gx - 0.5), gy: Math.round(gy - 0.5), structId: c.structId });
        } else if (c.code === 15 && this.textures.exists(`bs_scout_tower_${lv}`)) {
          const p = iso(gx, gy);
          const sk = `bs_scout_tower_${lv}`;
          // Kule karenin solunda duruyor: manifestteki taban çapası kullanılır (rozet, ışık ve halka kuleyle hizalı)
          const sm = store.manifest?.blitz_structures?.[sk.slice(3)];
          const img = this.add.image(p.x, p.y + 8, sk).setOrigin(sm?.ax ? sm.ax / sm.w : 0.5, sm?.ay ? sm.ay / sm.h : 0.72)
            .setScale(0.40 * (1 + (lv - 1) * 0.025)).setDepth(d + 2).setAlpha(alpha);
          if (tint !== null) img.setTint(tint);
          else if (useTeamColor) this._applyStructFx(img, shadeOwner, fxBase, c.structId);
          this._checkUpgradePop(c.structId, lv, img, gx, gy);
          objs.push(img);
          if (collectHits) hits.push({ img, gx: Math.round(gx - 0.5), gy: Math.round(gy - 0.5), structId: c.structId });
        } else if (c.code === 16) {
          const p = iso(gx, gy);
          const cont = this.add.container(p.x, p.y).setDepth(d + 2).setAlpha(alpha);
          const addPart = (sk, ox, oy, sc) => {
            if (!this.textures.exists(sk)) return;
            const im = this.add.image(ox, oy, sk).setScale(sc);
            if (tint !== null) im.setTint(tint);
            cont.add(im);
          };
          addPart('pine_grove_10', -28, -24, 0.36);
          addPart('weapon_rack_7', 8, -4, 0.52);
          addPart('crate_0', 26, 14, 0.54);
          addPart('barrel_3', -20, 16, 0.54);
          objs.push(cont);
          if (collectHits) hits.push({ img: cont, gx: Math.round(gx - 0.5), gy: Math.round(gy - 0.5), structId: c.structId });
        } else if (c.code === 17) {
          const p = iso(gx, gy);
          const cont = this.add.container(p.x, p.y).setDepth(d + 2).setAlpha(alpha);
          const bKey = c.team === 'blue' ? 'ui_banner_blue' : 'ui_banner_red';
          if (this.textures.exists('b_wood_post')) {
            const post = this.add.image(0, 8, 'b_wood_post').setOrigin(0.5, 0.85).setScale(0.55);
            if (tint !== null) post.setTint(tint);
            cont.add(post);
          }
          if (this.textures.exists(bKey)) {
            const ban = this.add.image(0, -34, bKey).setOrigin(0.5, 0.72).setScale(0.54);
            if (tint !== null) ban.setTint(tint);
            else if (useTeamColor) this._applyTeamShader(ban, shadeOwner);
            cont.add(ban);
          }
          objs.push(cont);
          if (collectHits) hits.push({ img: cont, gx: Math.round(gx - 0.5), gy: Math.round(gy - 0.5), structId: c.structId });
        } else if (C?.[kind]?.[c.team]) {
          const tieredKey = lv >= 2 && this.textures.exists(`c_${kind}_blue_lv${lv}`)
            ? `c_${kind}_blue_lv${lv}`
            : C[kind][c.team];
          const img = this._placeIsoSprite(tieredKey, gx, gy, d + 2, alpha, tint);
          if (img) {
            if (useTeamColor) this._applyStructFx(img, shadeOwner, fxBase, c.structId);
            this._checkUpgradePop(c.structId, lv, img, gx, gy);
            objs.push(img);
            if (collectHits) hits.push({ img, gx: Math.round(gx - 0.5), gy: Math.round(gy - 0.5), structId: c.structId });
          }
        }
        continue;
      }

      const mat = c.code === 1 ? 'wood' : 'stone';
      const wallDef = B?.walls?.[mat];
      let armCount = 0;
      if (wallDef) {
        for (const [arm, [dx, dy, dd]] of Object.entries(ARMS)) {
          const nb = cellsMap.get(ckey(gx + dx, gy + dy));
          if (nb && nb.ownerId === c.ownerId && nb.code >= 1 && nb.code <= 6) {
            armCount++;
            const armImg = this._placeIsoSprite(wallDef.arms[arm], gx, gy, d + dd * 10, alpha, tint);
            if (armImg) { if (useTeamColor) this._applyStructFx(armImg, null, FX_PLAIN, c.structId); objs.push(armImg); }
          }
        }
      }
      if (c.code <= 2 && wallDef) {
        const post = this._placeIsoSprite(wallDef.post, gx, gy, d, alpha, tint);
        if (post) { if (useTeamColor) this._applyStructFx(post, null, FX_PLAIN, c.structId); objs.push(post); if (collectHits) hits.push({ img: post, gx, gy, structId: c.structId }); }
      } else {
        // Duvar kollarını içine alan izometrik sekizgen taş burç soketi (duvar-kule boşluksuz birleşim!)
        if (armCount > 0) {
          const p = iso(gx, gy);
          const sg = this.add.graphics().setDepth(d + 0.5).setAlpha(alpha * 0.92);
          const rx = 28, ry = 28 * ISO_ELLIPSE;
          const oct = [];
          for (let oi = 0; oi < 8; oi++) {
            const ang = (oi / 8) * Math.PI * 2 + Math.PI / 8;
            oct.push({ x: p.x + Math.cos(ang) * rx, y: p.y + 4 + Math.sin(ang) * ry });
          }
          sg.fillStyle(0x27313d, 0.78).fillPoints(oct, true);
          sg.lineStyle(1.8, 0x9aa8b8, 0.72).strokePoints(oct, true);
          objs.push(sg);
        }
        const tDef = B?.towers?.[TIER_KIND[c.code]];
        const tk = tDef?.[c.team];
        if (tk) {
          const img = this._placeIsoSprite(tk, gx, gy, d + 1, alpha, tint);
          if (img) {
            if (useTeamColor) this._applyStructFx(img, shadeOwner, fxBase, c.structId);
            objs.push(img);
            if (collectHits) hits.push({ img, gx, gy, structId: c.structId });
          }
        }
      }
    }
    return { objs, hits };
  },

  /**
   * Artımlı yapı eşitlemesi: yalnız DEĞİŞEN yapıların (ve duvar bağlantısı için ±1 komşu hücrelerin) görselleri
   * yeniden kurulur. Eskiden herhangi bir bina değişince tüm haritadaki yapılar, rozet yazıları ve işçiler
   * baştan oluşturuluyordu (8 krallık sürekli inşa ederken 5–10 ms'lik kare takılmaları).
   */
  _syncStructures() {
    const structs = store.structures || [];
    // Kendini onaran karakollar (sunucu sh=1): şifa parıltısı her karede bu kümeye bakar
    const sh = new Set();
    for (const s of structs) if (s.sh) sh.add(s.id);
    this._outpostSelfHeal = sh;
    if (!this._cellObjs) this._cellObjs = new Map();   // hücre anahtarı -> { sig, objs, hits }
    if (!this._structRec) this._structRec = new Map(); // yapı id -> { sig, objs, torch, workers, badges }
    this._syncStructDamage(structs);
    const zo = store.zoneOwners || [];
    // Bölge sahipliği de imzada: karakol yıkılınca o bölgedeki yapılar anında tarafsız görünüme geçer
    const isNeutral = (s) => s.code !== 99 && s.zoneId >= 0 && zo.length > 0 && zo[s.zoneId] !== s.ownerId;
    // Her pakette sorulur: yazı birleştirmek yerine tek sayıya karılır (bellek ayrılmaz)
    let sig = structs.length;
    for (const s of structs) {
      const id = String(s.id);
      for (let i = 0; i < id.length; i++) sig = Math.imul(sig ^ id.charCodeAt(i), 16777619);
      sig = Math.imul(sig ^ (s.code * 16 + (s.level || 0) + (isNeutral(s) ? 8 : 0)), 16777619);
      sig = Math.imul(sig ^ (s.gx * 4096 + s.gy), 16777619);
      sig = Math.imul(sig ^ this._ownerColorInt(s.ownerId), 16777619);
    }
    if (sig === this._lastStructSig) return;
    this._lastStructSig = sig;

    this.allOcc.clear();
    this.ownOcc.clear();

    const cellsMap = new Map();
    const myId = store.myPlayerId;
    const liveIds = new Set();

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
        cellsMap.set(k, { code: st.code, team, ownerId: st.ownerId, level: st.level, structId: st.id, color: owner?.color, neutral });
      }

      // Yapıya bağlı ek görseller (meşale, işçi, seviye rozeti): yalnız bu yapının imzası değişirse yeniden kur
      liveIds.add(st.id);
      const ssig = `${st.code}:${st.level}:${st.gx},${st.gy}:${st.ownerId}:${owner?.color || ''}:${team}:${neutral ? 'n' : ''}`;
      const prevEx = this._structRec.get(st.id);
      if (prevEx && prevEx.sig === ssig) continue;
      if (prevEx) this._destroyStructExtras(prevEx);
      const ex = { sig: ssig, objs: [], torch: [], workers: [], badges: [] };
      this._structRec.set(st.id, ex);

      const p = isCamp(st.code) ? iso(st.gx + 0.5, st.gy + 0.5) : iso(st.gx, st.gy);
      const baseD = 1000 + ((isCamp(st.code) ? st.gx + st.gy + 1 : st.gx + st.gy) * 10);

      // Savunma kuleleri: korkuluk köşelerine oturan gerçek meşale (sap + demir kafes + canlı alev) + küçük sıcak hale.
      // Işık havuzu kule başına TEK kaynak olarak kulenin dibine düşer (daynight.js, kümelenir; beyaza yanmaz).
      const towerKind = st.code >= 3 && st.code <= 6 ? TIER_KIND[st.code] : null;
      const thM = store.manifest?.fx?.torch_held;
      const useHeld = !!thM && this.textures.exists('torch_held');
      // Sahipsiz (terk edilmiş) yapıda ateş ve pencere ışığı yanmaz
      if (!neutral && towerKind && TOWER_TORCH_MOUNTS[towerKind] && (useHeld || this.textures.exists('dn_torch'))) {
        TOWER_TORCH_MOUNTS[towerKind].forEach(([tx, ty], ti) => {
          // Blender meşalesi: korkuluk köşesine tutamağından oturur (ölçek: 1/k → yapılarla aynı metre/piksel)
          const torch = useHeld
            ? this.add.image(p.x + tx, p.y + ty + 8, 'torch_held', `t_${(ti * 7) % 20}`)
              .setOrigin(thM.ax / thM.fw, thM.ay / thM.fh).setScale(1 / thM.k).setDepth(baseD + 4.2)
            : this.add.image(p.x + tx, p.y + ty, 'dn_torch', ti % 6).setOrigin(0.5, 0.96).setScale(0.48).setDepth(baseD + 4.2);
          const flameDy = useHeld ? (thM.ay - thM.flameY) / thM.k - 8 : 96 * 0.48 * 0.50;
          const glow = this.textures.exists('torch_glow')
            ? this.add.image(p.x + tx, p.y + ty - flameDy, 'torch_glow')
              .setBlendMode(Phaser.BlendModes.ADD).setScale(0.30).setAlpha(0.35).setDepth(baseD + 4.3)
            : null;
          ex.objs.push(torch);
          if (glow) ex.objs.push(glow);
          ex.torch.push({
            spr: glow || torch, torch, baseScale: 0.30, phase: Math.random() * 10, small: true,
            frame0: ti * 3,
            pool: ti === 0 ? { x: p.x, y: p.y + 6, r: 560 } : null,
            top: { x: p.x + tx, y: p.y + ty - 8 },
          });
        });
      }

      if (!neutral && (st.code === 99 || (isCamp(st.code) && st.code !== 17 && (st.level || 1) >= 3)) && this.textures.exists('torch_glow')) {
        const sLv = st.level || 1;
        const pts = st.code === 99
          ? (sLv >= 4 ? [[-52, -30], [50, -26], [-32, -88], [32, -88], [0, -124]] : [[-48, -28], [46, -24], [0, -108]])
          : (sLv >= 5 ? [[-26, -34], [26, -34]] : [[0, -48]]);
        for (const [tx, ty] of pts) {
          const tg = this.add.image(p.x + tx, p.y + ty, 'torch_glow')
            .setBlendMode(Phaser.BlendModes.ADD).setScale(st.code === 99 ? 1.15 : 0.78).setAlpha(0.72).setDepth(baseD + 4);
          ex.objs.push(tg);
          ex.torch.push({ spr: tg, baseScale: tg.scale, phase: Math.random() * 10 });
        }
      }

      // Sınır Karakolu = şifa sancağı: halka yerine sıcak altın ışık. Zeminde yumuşak ışık havuzu + güneş armasında
      // nefes alır gibi parıltı; karakol kendini onarırken (sh) ikisi de belirgin biçimde güçlenir.
      if (st.code === 17 && !neutral && this.textures.exists('torch_glow')) {
        const lvS = 1 + ((st.level || 1) - 1) * 0.025;
        const embZ = [3.14, 3.40, 3.70, 3.98, 4.25][Math.min(5, Math.max(1, st.level || 1)) - 1];
        const pool = this.add.image(p.x, p.y + 2, 'torch_glow')
          .setBlendMode(Phaser.BlendModes.ADD).setScale(2.8 * lvS, 1.4 * lvS).setAlpha(0.3).setDepth(baseD - 1);
        const emb = this.add.image(p.x, p.y - embZ * 21.3 * 1.3 * lvS, 'torch_glow')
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
          const wp = iso(st.gx + 1.05, st.gy + 0.95);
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
        const yOff = st.code === 99 ? -157 - Math.max(0, st.level - 3) * 8 : st.code === 17 ? -this._outpostTopY(st.level) - 6 : -111;
        const bCont = this.add.container(p.x, p.y + yOff).setDepth(baseD + 12);
        const kCol = this._ownerColorInt(neutral ? NEUTRAL_OWNER : st.ownerId);
        // Rozet zemini bir kez dokuya pişirilir (Graphics her karede yeniden üçgenlenmez → kare başı ~0.2 ms/rozet kazanç)
        const bKey = `sbadge_${kCol.toString(16)}_${st.level >= 5 ? 'g' : 'n'}`;
        if (!this.textures.exists(bKey)) {
          const bgG = this.make.graphics({ x: 0, y: 0 }, false);
          bgG.fillStyle(0x09111a, 0.90).fillRoundedRect(2, 2, 44, 20, 4);
          bgG.fillStyle(kCol, 0.96).fillRoundedRect(4, 4, 4, 16, 2);
          bgG.lineStyle(1.5, st.level >= 5 ? 0xffe082 : 0xe5c168, 0.95).strokeRoundedRect(2, 2, 44, 20, 4);
          bgG.generateTexture(bKey, 48, 24);
          bgG.destroy();
        }
        const bg = this.add.image(0, 0, bKey);
        const txt = this.add.text(3, 0, `Sv.${st.level}`, {
          fontFamily: "'Alegreya Sans', system-ui, sans-serif", fontSize: '12.5px', fontStyle: '800',
          color: st.level >= 5 ? '#ffe896' : '#fef0c7',
        }).setOrigin(0.5, 0.5).setResolution(2);
        bCont.add([bg, txt]).setScale(this._badgeK || 1);
        ex.badges.push(bCont);
      }
    }
    for (const [id, ex] of this._structRec) {
      if (liveIds.has(id)) continue;
      this._destroyStructExtras(ex); this._structRec.delete(id);
      this._dmgStage.get(id)?.smoke?.destroy(); this._dmgStage.delete(id);
    }

    // Hücre görselleri: değişen hücreler + ±1 komşuları (duvar bağlantı parçaları komşuya bakar)
    const cellSig = (c) => `${c.code}:${c.team}:${c.ownerId}:${c.level}:${c.structId}:${c.color || ''}:${c.neutral ? 'n' : ''}`;
    const dirty = new Set();
    const markAround = (k) => {
      const [gx, gy] = k.split(',').map(Number);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const nk = ckey(gx + dx, gy + dy);
        if (cellsMap.has(nk) || this._cellObjs.has(nk)) dirty.add(nk);
      }
      dirty.add(k);
    };
    for (const [k, c] of cellsMap) {
      const prev = this._cellObjs.get(k);
      if (!prev || prev.sig !== cellSig(c)) markAround(k);
    }
    for (const k of this._cellObjs.keys()) if (!cellsMap.has(k)) markAround(k);

    for (const k of dirty) {
      const prev = this._cellObjs.get(k);
      if (prev) { for (const o of prev.objs) o.destroy(); this._cellObjs.delete(k); }
      const c = cellsMap.get(k);
      if (!c) continue;
      const res = this._composeStructures(cellsMap, { onlyKeys: [k], depthBase: 1000, alpha: 1, collectHits: true });
      this._cellObjs.set(k, { sig: cellSig(c), objs: res.objs, hits: res.hits });
    }

    // Düz listeler (görünürlük ayıklaması, isabet testi, meşale titreşimi) kayıtlardan yeniden toplanır
    const objs = [], badges = [], workers = [], torch = [], hits = [];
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
    }
    this.structObjs = objs;
    this.structBadges = badges;
    this.structWorkers = workers;
    this.torchGlows = torch;
    this.allHits = hits;
    this.ownHits = hits.filter((h) => !!this.ownOcc.get(ckey(h.gx, h.gy)));
    this._cellsCache = cellsMap;
    if (this.gridVisible) this._redrawGrid();
    this.syncDemolishVisuals();
  },

  _destroyStructExtras(ex) {
    for (const o of ex.objs) o.destroy();
    for (const w of ex.workers) w.destroy();
    for (const b of ex.badges) b.destroy();
  },

  /** Dinamik 3B Boolean-oyma Kurt İni (wolf_den / wolf_den_ruined) sprite katmanını senkronize eder */
  _syncWolfDens() {
    const dens = store.wolfDens || [];
    const BS = store.manifest?.blitz_structures || {};
    const seen = new Set();

    for (const den of dens) {
      seen.add(den.z);
      const wx = den.wx * WORLD_SCALE;
      const wy = den.wy * WORLD_SCALE;
      const wantKey = den.dead ? 'wolf_den_ruined' : 'wolf_den';
      const texKey = `bs_${wantKey}`;
      if (!this.textures.exists(texKey)) continue;
      const meta = BS[wantKey];
      const ox = meta && meta.w ? meta.ax / meta.w : 0.5;
      const oy = meta && meta.h ? meta.ay / meta.h : 0.62;
      const sc = den.dead ? DEN_SCALE * 0.96 : DEN_SCALE;
      const denTint = store.season === 'winter' ? 0xdbeafe : 0xffffff;

      let rec = this.wolfDenSprites.get(den.z);
      if (!rec) {
        const img = this.add.image(wx, wy, texKey)
          .setOrigin(ox, oy)
          .setScale(sc)
          .setDepth(1000 + (wy / TH2) * 10 + 1);
        this._denLook(img, denTint, den);
        rec = { zoneId: den.z, wx, wy, key: texKey, img, dead: !!den.dead, totems: this._makeDenTotems(den.z, wx, wy) };
        this.wolfDenSprites.set(den.z, rec);
      } else {
        rec.wx = wx; rec.wy = wy;
        rec.img.setPosition(wx, wy).setDepth(1000 + (wy / TH2) * 10 + 1);
        this._denLook(rec.img, denTint, den);
        if (rec.key !== texKey) {
          rec.key = texKey;
          rec.dead = !!den.dead;
          rec.img.setTexture(texKey).setOrigin(ox, oy).setScale(sc);
          // Yıkılan inin sınır totemleri devrilir (gizlenir)
          for (const t of rec.totems || []) t.setVisible(!rec.dead);
        }
      }
    }

    for (const [zid, rec] of this.wolfDenSprites.entries()) {
      if (!seen.has(zid)) {
        rec.img.destroy();
        for (const t of rec.totems || []) t.destroy();
        this.wolfDenSprites.delete(zid);
      }
    }
  },

  /** İn: takım rengi yok, mevsim tonu çarpan; kenar, gölge ve hasar basamağı yapılarla ortak */
  _denLook(img, tint, den) {
    if (!this.hasTeamShader) { img.setTint(tint); return; }
    const f = den.dead || !den.mhp ? 1 : den.hp / den.mhp;
    const code = FX_PLAIN + (f < 0.33 ? 2 : f < 0.66 ? 1 : 0) + 0.25;
    if (img._fxCode === code && img.tintTopLeft === tint) return;
    img._fxCode = code;
    img.setPipeline('TeamColor').setTint(tint);
    img.tintFill = code;
  },

  /** Küçük kurt bölgesi sprite'ları için manifest çapası + inle aynı metre/piksel ölçeği (k tabanlı) */
  _bsMeta(name, fallbackScale) {
    const m = store.manifest?.blitz_structures?.[name];
    const ox = m && m.w ? m.ax / m.w : 0.5;
    const oy = m && m.h ? m.ay / m.h : 0.55;
    const den = store.manifest?.blitz_structures?.wolf_den;
    const sc = m?.k && den?.k ? (0.46 * den.k) / m.k : fallbackScale;  // birim ölçeği eski in ölçeğiyle (0.46) aynı kalır
    return { ox, oy, sc };
  },

  /** Kurt bölgesi sınır totemleri: inin çevresinde, aynı bölgede kalan 3 sabit noktaya kafatası totemi diker */
  _makeDenTotems(zoneId, wx, wy) {
    if (!this.textures.exists('bs_wolf_totem')) return [];
    const out = [];
    const seedA = (zoneId * 2.399) % (Math.PI * 2);
    for (let i = 0; i < 3; i++) {
      const a = seedA + i * (Math.PI * 2 / 3);
      for (const rr of [240, 190, 150]) {
        const tx = wx + Math.cos(a) * rr;
        const ty = wy + Math.sin(a) * rr * ISO_ELLIPSE;
        if (this.hitTestZone(tx, ty) !== zoneId || this._isTerrainBlocked(tx, ty)) continue;
        const tm = this._bsMeta('wolf_totem', 0.34);
        const img = this.add.image(tx, ty, 'bs_wolf_totem')
          .setOrigin(i % 2 === 1 ? 1 - tm.ox : tm.ox, tm.oy)
          .setScale(tm.sc)
          .setFlipX(i % 2 === 1)
          .setDepth(1000 + (ty / TH2) * 10 + 1);
        this._applyFx(img, null, FX_PLAIN);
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
    if (!this.textures.exists('bs_wolf_trap')) return;
    const seen = new Set();
    for (const t of traps) {
      seen.add(t.id);
      const wx = t.wx * WORLD_SCALE, wy = t.wy * WORLD_SCALE;
      const key = t.armed || !this.textures.exists('bs_wolf_trap_sprung') ? 'bs_wolf_trap' : 'bs_wolf_trap_sprung';
      let rec = this.trapSprites.get(t.id);
      if (!rec) {
        const tm = this._bsMeta('wolf_trap', 0.26);
        const img = this.add.image(wx, wy, key).setOrigin(tm.ox, tm.oy).setScale(tm.sc).setDepth(1000 + (wy / TH2) * 10);
        rec = { img, key, wx, wy };
        this.trapSprites.set(t.id, rec);
      } else if (rec.key !== key) {
        rec.key = key;
        rec.img.setTexture(key);
      }
      // Kurulu kapan yaprak altında yarı gizli; kapanmış kapan tam görünür
      rec.img.setAlpha(t.armed ? 0.82 : 1.0);
    }
    for (const [id, rec] of this.trapSprites.entries()) {
      if (!seen.has(id)) { rec.img.destroy(); this.trapSprites.delete(id); }
    }
  },

  /** Yükseltilmekte olan dost yapıların üzerinde kalan süre (N sn) ve ilerleme çubuğu rozeti */
  _updateUpgradeBadges(camZoom, time) {
    if (!this.upgradeBadges) this.upgradeBadges = [];
    // Kademe rozeti orta uzaklıkta küçülüp okunmaz olmasın
    const bk = Math.round(Phaser.Math.Clamp(0.62 / Math.max(0.1, camZoom), 1, 1.9) * 10) / 10;
    if (bk !== this._badgeK) { this._badgeK = bk; for (const b of this.structBadges) b.setScale(bk); }
    if (store.mode !== 'playing' || camZoom < 0.16) {
      for (const ub of this.upgradeBadges) ub.cont.setVisible(false);
      return;
    }
    const list = [];
    for (const st of store.structures || []) {
      if (st.ownerId === store.myPlayerId && st.ug && st.hp > 0) list.push(st);
    }
    if (!list.length) {
      for (const ub of this.upgradeBadges) ub.cont.setVisible(false);
      return;
    }

    const nowPerf = performance.now();
    const ts = Math.max(0.1, store.timeScale || 1);
    const badgeScale = Phaser.Math.Clamp(0.92 / Math.max(0.24, camZoom), 0.95, 2.2);
    const maxSlots = Math.min(12, list.length);

    while (this.upgradeBadges.length < maxSlots) {
      const bg = this.add.graphics();
      const txt = this.add.text(0, -3.5, '', {
        fontFamily: 'Manrope, -apple-system, sans-serif',
        fontSize: '11px',
        fontStyle: '800',
        color: '#fde68a',
      }).setOrigin(0.5);
      const cont = this.add.container(0, 0, [bg, txt]).setDepth(8895).setVisible(false);
      this.upgradeBadges.push({ cont, bg, txt });
    }

    for (let i = 0; i < this.upgradeBadges.length; i++) {
      const ub = this.upgradeBadges[i];
      if (i >= maxSlots) {
        ub.cont.setVisible(false);
        continue;
      }
      const st = list[i];
      const left = typeof st.ugEnd === 'number'
        ? Math.max(0, (st.ugEnd - nowPerf) / 1000)
        : Math.max(0, Number(st.ug[1]) || 0);
      const total = Math.max(1, Number(st.ug[2]) || 1) / ts;
      const frac = Phaser.Math.Clamp(1 - left / total, 0, 1);
      const secText = `${Math.ceil(left)} sn`;
      if (ub.txt.text !== secText) ub.txt.setText(secText);

      const p = isCamp(st.code) ? iso(st.gx + 0.5, st.gy + 0.5) : iso(st.gx, st.gy);
      const yOff = (st.code === 99 ? 172 + Math.max(0, st.level - 3) * 8 : st.code === 17 ? this._outpostTopY(st.level) + 22 : isCamp(st.code) ? 126 : 98)
        + (st.level >= 2 && (st.code === 99 || isCamp(st.code)) ? 11 * (this._badgeK || 1) : 0) + 4 * badgeScale;
      const w = 56, h = 22;

      ub.bg.clear();
      ub.bg.fillStyle(0x050a10, 0.58).fillRoundedRect(-w / 2 + 1, -h / 2 + 1.8, w, h, 5);
      ub.bg.fillStyle(0x0c1622, 0.94).fillRoundedRect(-w / 2, -h / 2, w, h, 5);
      ub.bg.lineStyle(1.3, 0xe5c168, 0.90).strokeRoundedRect(-w / 2, -h / 2, w, h, 5);
      // Alt ilerleme çubuğu
      const barW = w - 10, barH = 3.5;
      const bx = -barW / 2, by = h / 2 - 5.5;
      ub.bg.fillStyle(0x1e293b, 0.95).fillRoundedRect(bx, by, barW, barH, 1.5);
      ub.bg.fillStyle(0xf5c85c, 0.98).fillRoundedRect(bx, by, Math.max(2, barW * frac), barH, 1.5);

      ub.cont.setPosition(p.x, p.y - yOff).setScale(badgeScale).setVisible(true);
    }
  },
};
