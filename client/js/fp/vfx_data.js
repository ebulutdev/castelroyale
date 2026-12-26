// Komutan yeteneklerinin gösterim tarifleri (vfx.js oynatır, init'te düz sayısal tabloya derler).
//
//   RECIPES[kimlik] = { feel: [[t, tür, ayar]…], strike: [[t, tür, ayar]…] }
//   feel   : hazırlık. t, hazırlık süresinin PAYIDIR (0 basış, 1 vuruş anı); süreyi sunucunun `wind`i belirler.
//   strike : vuruş. t saniyedir (0 = vuruş karesi).
// Süre ve yarıçap burada YAZMAZ: r / len / dur olaydan ve config'ten gelir, tarif yalnız ORAN verir.
//
// Ayarlar (yazılmayan 0 sayılır, belirtilenler dışında):
//   n      parça sayısı (kademe ve uzaklıkla kısılır)      r      yarıçap = olayın yarıçapı × r      band  1..3: ultinin kaçıncı halkası
//   m      metre cinsinden sabit boy (r yerine)            len    olayın menzili × len               size  parça boyu, m
//   life   görüntünün ömrü, sn                             dur    ömür = etkinin süresi × dur        h     yerden yükseklik, m
//   fwd    ileri kaydırma, m                               out    dışa hız, m/sn                     up    yukarı hız, m/sn
//   spread parçaların çıktığı halka = yarıçap × spread     at     1: hedefte                         color (0: türün rengi), heat, glow, k (şiddet; varsayılan 1)
//   heat   parlaklık çarpanı (0 = 1); çatlak ve sürtünme izinde heat kor süresi, glow sönme süresidir (sn)
//   wall   1: parçalar halkanın çevresine eşit ve sıkı dizilir (kor ve toz duvarı)     tan  teğet boyunca hız, m/sn
//   must   1: her kademede ve uzakta da oynar              hold   1: vuruşta kalkar                  fol   1: birimi izler
import { COLORS as C, IDS } from './ability_contract.js';

/** Ortak görüntü ömürleri (sn): izin soğuyup silinmesi */
export const LIFE = Object.freeze({ scar: 6, doomScar: 12, dust: 1.5, flash: 0.06, bright: 0.35, cool: 1.65 });
const { scar, doomScar, dust, bright, cool } = LIFE;   // çatlak bright sn parlar, cool sn'de söner (kor toplam 2 sn), yanığı life sonuna kadar kalır
const WARM = 0xffd9a0;

export const RECIPES = {
  warcry: {
    feel: [
      [0, 'dust', { n: 5, m: 0.8, spread: 0.7, out: 0.7, up: 0.3, size: 0.5, life: 0.9, k: 0.5 }],
      [0.2, 'rumble', { k: 0.12, life: 0.25 }],
    ],
    strike: [
      [0, 'sound', { r: 1, h: 1.4, life: 0.7, color: C.gold, heat: 1, glow: 1, k: 1.6, must: 1 }],
      [0.09, 'sound', { r: 0.78, h: 0.7, life: 0.55, color: C.gold, heat: 0.6, glow: 0.7, k: 0.7 }],
      [0, 'ring', { r: 1, life: 0.8, color: C.gold, heat: 1.4, glow: 1, must: 1 }],
      [0.45, 'ring', { r: 0.98, life: 3, color: C.gold, heat: 0.7, glow: 1, k: 0.35 }],
      [0, 'grass', { r: 1, life: 0.8 }],
      [0, 'glint', { dur: 1, color: 0xffe08a }],
      [0, 'shock', { k: 0.6, life: 0.45 }],
      [0, 'rumble', { k: 0.4, life: 0.5 }],
      [0, 'kick', { up: 0.16, out: 60 }],
      [0.02, 'dust', { n: 26, r: 1, spread: 0.18, out: 7, up: 0.5, size: 0.8, life: 1.1, h: 0.2, k: 0.55 }],
    ],
  },

  shieldwall: {
    feel: [
      [0, 'dust', { n: 4, m: 0.7, spread: 0.7, out: 0.6, up: 0.25, size: 0.45, life: 0.8, k: 0.5 }],
    ],
    strike: [
      [0, 'wall', { dur: 1, size: 1, color: 0x5a9cff, heat: 1.35, glow: 1 }],
      [0, 'ring', { r: 1, life: 0.75, color: C.steel, heat: 1.1, glow: 1, must: 1 }],
      [0, 'sparks', { n: 14, h: 1, fwd: 0.9, up: 0.7, size: 4, k: 1 }],
      [0, 'shake', { k: 0.28 }],
      [0, 'kick', { up: -0.12, out: 15 }],
      [0.02, 'dust', { n: 12, m: 1.6, spread: 0.7, out: 2.4, up: 0.4, size: 0.7, life: 1, h: 0.15, k: 0.5 }],
    ],
  },

  quake: {
    feel: [
      [0, 'dust', { n: 7, m: 1, spread: 0.9, out: 0.8, up: 0.4, size: 0.55, life: 0.9, k: 0.6 }],
      [0.45, 'rumble', { k: 0.2, life: 0.25 }],
    ],
    strike: [
      [0, 'crack', { r: 1.08, life: scar, color: C.ember, heat: bright, glow: cool, must: 1 }],
      [0, 'ring', { r: 1, life: 0.45, color: WARM, heat: 1, glow: 1, must: 1 }],
      [0, 'flash', { k: 0.35 }],
      [0, 'shock', { k: 0.45, life: 0.35 }],
      [0, 'shake', { k: 0.62 }],
      [0, 'rumble', { k: 0.5, life: 0.6 }],
      [0, 'kick', { up: -0.5, out: 30 }],
      [0, 'fire', { n: 24, r: 1, wall: 1, spread: 0.62, out: 4, up: 0.8, tan: 1.2, size: 0.6, life: 0.42, h: 0.2, heat: 1, glow: 1 }],
      [0, 'rock', { n: 16, r: 1, spread: 0.5, out: 2.6, up: 4.6, size: 0.17, life: 1.7, h: 0.1, heat: 0.12 }],
      [0.02, 'dust', { n: 34, r: 1, spread: 0.55, out: 4.2, up: 1.1, size: 1, life: dust, h: 0.25 }],
      [0.06, 'chips', { n: 12, k: 1, size: 0.05, h: 0.2 }],
      [0.18, 'smoke', { n: 10, r: 1, spread: 0.6, out: 0.4, up: 0.7, size: 1, life: 2.6, h: 0.2, k: 0.5 }],
    ],
  },

  rally: {
    feel: [
      [0.1, 'dust', { n: 3, m: 0.7, spread: 0.7, out: 0.5, up: 0.25, size: 0.45, life: 0.8, k: 0.4 }],
    ],
    strike: [
      [0, 'sound', { m: 3.4, h: 1.2, life: 0.5, color: C.gold, heat: 0.7, glow: 0.8 }],
      [0, 'pillar', { at: 1, m: 0.55, len: 0, size: 7, dur: 1, color: C.gold, heat: 1, glow: 1, must: 1 }],
      [0, 'standard', { at: 1, m: 2.1, dur: 1, color: C.gold, must: 1 }],
      [0.05, 'ring', { at: 1, m: 3.2, life: 0.5, color: C.gold, heat: 1, glow: 1 }],
      [0.05, 'flow', { dur: 0.35, color: C.gold }],
      [0, 'dust', { at: 1, n: 12, m: 1.8, spread: 0.5, out: 2.2, up: 0.5, size: 0.7, life: 1.1, h: 0.15, k: 0.6 }],
      [0, 'rumble', { k: 0.22, life: 0.4 }],
      [0, 'kick', { up: 0.06, out: 25 }],
    ],
  },

  breach: {
    feel: [
      [0, 'dust', { n: 8, m: 1, spread: 0.8, out: 1.4, up: 0.5, size: 0.6, life: 0.9, k: 0.7 }],
    ],
    strike: [
      [0, 'cone', { fol: 1, fwd: 3, h: 1.05, m: 0.7, size: 1.9, dur: 1, color: C.white, heat: 0.6, glow: 0.7, k: 0.5, must: 1 }],
      [0, 'trail', { len: 1, m: 0.65, life: scar, color: 0x4a3420, k: 1, must: 1 }],
      [0, 'wake', { dur: 1, color: C.white }],
      [0, 'shake', { k: 0.25 }],
      [0, 'kick', { up: 0.2, out: 90 }],
      [0, 'dust', { n: 14, m: 1.2, spread: 0.7, out: 2.6, up: 0.6, size: 0.8, life: 1.2, h: 0.15, k: 0.8 }],
    ],
  },

  spear: {
    feel: [
      [0, 'tip', { hold: 1, dur: 1, color: C.bolt }],
      [0, 'dust', { n: 3, m: 0.7, spread: 0.7, out: 0.4, up: 0.2, size: 0.4, life: 0.7, k: 0.4 }],
    ],
    // Patlama çoğu kez 20 m ötededir: parçalar uzaktan okunacak boydadır
    strike: [
      [0, 'streak', { h: 1.4, len: 1, m: 0.16, life: 0.45, color: C.bolt, heat: 1.6, glow: 1, must: 1 }],
      [0, 'trail', { len: 1, m: 0.3, life: 2.4, color: 0x2c2a30, k: 0.7 }],
      [0, 'kick', { up: 0.14, out: 25 }],
      [0.03, 'bolt', { at: 1, m: 0.8, size: 13, life: 0.38, color: C.bolt, heat: 1.6, glow: 1, must: 1 }],
      [0.03, 'spear', { at: 1, size: 1.25, life: 3.2, heat: 1, color: C.bolt, must: 1 }],
      [0.03, 'crack', { at: 1, r: 1.1, life: scar, color: C.bolt, heat: bright, glow: cool, must: 1 }],
      [0.03, 'ring', { at: 1, r: 1, life: 0.5, color: C.bolt, heat: 1.6, glow: 1, must: 1 }],
      [0.03, 'sound', { at: 1, r: 0.9, h: 0.3, life: 0.4, color: C.bolt, heat: 1.2, glow: 1 }],
      [0.03, 'flash', { at: 1, k: 0.55 }],
      [0.03, 'shake', { at: 1, k: 0.5 }],
      [0.03, 'rumble', { at: 1, k: 0.9, life: 0.5 }],
      [0.03, 'sparks', { at: 1, n: 40, h: 0.5, up: 1, size: 8, k: 1 }],
      [0.03, 'fire', { at: 1, n: 12, r: 1, spread: 0.3, out: 4, up: 2.6, size: 0.9, life: 0.35, h: 0.3, color: C.bolt, heat: 1, glow: 1, must: 1 }],
      [0.03, 'rock', { at: 1, n: 14, r: 1, spread: 0.3, out: 2.8, up: 5.5, size: 0.2, life: 1.6, h: 0.1 }],
      [0.04, 'dust', { at: 1, n: 30, r: 1, spread: 0.4, out: 3.4, up: 2, size: 1.4, life: dust, h: 0.4 }],
      [0.06, 'smoke', { at: 1, n: 10, r: 1, spread: 0.3, out: 0.3, up: 1, size: 1.2, life: 2.4, h: 0.4, k: 0.7 }],
      [0.05, 'crackle', { at: 1, life: 1, color: C.bolt }],
    ],
  },

  banner: {
    feel: [
      [0, 'dust', { n: 4, m: 0.7, spread: 0.7, out: 0.6, up: 0.3, size: 0.45, life: 0.8, k: 0.5 }],
    ],
    strike: [
      [0, 'plant', { dur: 1 }],
      [0, 'ring', { r: 1, life: 0.6, color: C.gold, heat: 1, glow: 1, must: 1 }],
      [0, 'shake', { k: 0.3 }],
      [0, 'rumble', { k: 0.25, life: 0.35 }],
      [0, 'kick', { up: -0.2, out: 15 }],
      [0, 'chips', { n: 8, k: 0.8, size: 0.045, h: 0.15 }],
      [0, 'dust', { n: 20, r: 1, spread: 0.12, out: 4, up: 0.7, size: 0.75, life: 1.3, h: 0.15, k: 0.8 }],
    ],
  },

  doom: {
    feel: [
      [0, 'darken', { k: 0.8, hold: 1 }],
      [0, 'rumble', { k: 0.3, life: 1.1 }],
      [0, 'dust', { n: 12, m: 1.8, spread: 0.9, out: -0.6, up: 0.9, size: 0.7, life: 1.2, k: 0.7 }],
      [0.35, 'tip', { hold: 1, dur: 1, color: C.bolt }],
      [0.45, 'dust', { n: 12, m: 3, spread: 1, out: -1.6, up: 0.8, size: 0.7, life: 1, k: 0.6 }],
      [0.72, 'bolt', { fol: 1, fwd: 0.9, h: 1.9, m: 0.4, size: 16, life: 0.3, color: C.bolt, heat: 1, glow: 1, must: 1 }],
      [0.72, 'shake', { k: 0.25 }],
    ],
    strike: [
      [0, 'flash', { k: 0.38 }],
      [0, 'shock', { k: 1, life: 0.6 }],
      [0, 'shake', { k: 0.85 }],
      [0, 'rumble', { k: 1, life: 1.3 }],
      [0, 'kick', { up: -0.8, out: 80 }],
      [0, 'crack', { band: 1, r: 1.1, life: doomScar, color: C.ember, heat: bright, glow: cool, must: 1 }],
      [0, 'ring', { band: 1, r: 1, life: 0.5, color: WARM, heat: 1, glow: 1, must: 1 }],
      [0, 'fire', { n: 30, band: 1, r: 1, wall: 1, spread: 0.78, out: 2.4, up: 0.6, tan: 1.4, size: 0.85, life: 0.5, h: 0.2, heat: 0.35, glow: 1, must: 1 }],
      [0, 'rock', { n: 14, band: 1, r: 1, spread: 0.6, out: 3, up: 6.5, size: 0.24, life: 2.2, h: 0.1, heat: 0.18 }],
      [0.06, 'dust', { n: 22, band: 1, r: 1, wall: 1, spread: 0.72, out: 1.6, up: 1.1, tan: 0.7, size: 1.1, life: 1.6, h: 0.35 }],
      [0.17, 'crack', { band: 2, r: 1.06, life: doomScar, color: C.ember, heat: bright, glow: cool, must: 1 }],
      [0.17, 'ring', { band: 2, r: 1, life: 0.5, color: WARM, heat: 1.1, glow: 1, must: 1 }],
      [0.17, 'fire', { n: 56, band: 2, r: 1, wall: 1, spread: 0.86, out: 2, up: 0.7, tan: 1.6, size: 1.05, life: 0.6, h: 0.3, heat: 1, glow: 1, must: 1 }],
      [0.17, 'rock', { n: 14, band: 2, r: 1, spread: 0.8, out: 2, up: 5.5, size: 0.22, life: 2, h: 0.1, heat: 0.12 }],
      [0.23, 'dust', { n: 34, band: 2, r: 1, wall: 1, spread: 0.8, out: 1.8, up: 1.2, tan: 0.8, size: 1.3, life: 1.8, h: 0.4 }],
      [0.17, 'shake', { k: 0.35 }],
      [0.34, 'crack', { band: 3, r: 1.04, life: doomScar, color: C.ember, heat: bright, glow: cool, must: 1 }],
      [0.34, 'ring', { band: 3, r: 1, life: 0.65, color: WARM, heat: 1.3, glow: 1, must: 1 }],
      [0.34, 'fire', { n: 78, band: 3, r: 1, wall: 1, spread: 0.9, out: 2.2, up: 0.8, tan: 1.8, size: 1.1, life: 0.65, h: 0.3, heat: 1, glow: 1, must: 1 }],
      [0.34, 'rock', { n: 12, band: 3, r: 1, spread: 0.9, out: 1.6, up: 4.6, size: 0.2, life: 1.8, h: 0.1 }],
      [0.4, 'dust', { n: 48, band: 3, r: 1, wall: 1, spread: 0.86, out: 1.8, up: 1.4, tan: 0.9, size: 1.5, life: 2, h: 0.45 }],
      [0.34, 'shake', { k: 0.25 }],
      [0.6, 'smoke', { n: 26, band: 3, r: 1, spread: 0.6, out: 0.4, up: 0.8, size: 1.5, life: 4, h: 0.3, k: 0.6 }],
      [1.6, 'smoke', { n: 14, band: 2, r: 1, spread: 0.7, out: 0.2, up: 0.7, size: 1.3, life: 4, h: 0.2, k: 0.45 }],
    ],
  },
};

// ---------------------------------------------------------------- derleme

/** Türler. İlk ikisi vfx_mat.js'in işlevlerine gider; EXTRA'yı vfx.js kendi oynatır. */
export const GROUND = ['crack', 'ring', 'trail', 'standard'];
export const AIR = ['sound', 'pillar', 'cone', 'bolt', 'streak'];
export const SMOKE = ['smoke', 'fire', 'dust'];
export const PROP = ['rock', 'spear', 'banner'];
export const EXTRA = ['flash', 'shock', 'shake', 'rumble', 'kick', 'sparks', 'chips', 'darken', 'grass', 'glint', 'wall', 'flow', 'wake', 'crackle', 'tip', 'plant'];
/** Tür numarası → ad. Aralıklar: GROUND | AIR | SMOKE | PROP | EXTRA */
export const OPS = [...GROUND, ...AIR, ...SMOKE, ...PROP, ...EXTRA];
export const COLS = ['t', 'op', 'n', 'r', 'band', 'm', 'len', 'size', 'life', 'dur', 'h', 'fwd', 'out', 'up', 'spread', 'wall', 'tan', 'at', 'color', 'heat', 'glow', 'k', 'must', 'hold', 'fol'];
export const W = COLS.length;

/** Tarifler → { table: Float64Array (satır başına W sayı), from/count: [kimlik × 2 + (0 feel | 1 strike)] } */
export function compile() {
  const rows = [], from = new Int32Array(IDS.length * 2), count = new Int32Array(IDS.length * 2);
  IDS.forEach((id, i) => ['feel', 'strike'].forEach((part, p) => {
    const steps = RECIPES[id][part].map(([t, op, o]) => {
      const no = OPS.indexOf(op);
      if (no < 0) throw new Error(`${id}.${part}: bilinmeyen tür ${op}`);
      for (const k in o) if (!COLS.includes(k)) throw new Error(`${id}.${part}.${op}: bilinmeyen ayar ${k}`);
      return COLS.map((c) => (c === 't' ? t : c === 'op' ? no : o[c] ?? (c === 'k' ? 1 : 0)));
    }).sort((a, b) => a[0] - b[0]);
    from[i * 2 + p] = rows.length; count[i * 2 + p] = steps.length;
    rows.push(...steps);
  }));
  const table = new Float64Array(rows.length * W);
  rows.forEach((r, i) => table.set(r, i * W));
  return { table, from, count };
}
