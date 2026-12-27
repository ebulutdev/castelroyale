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
//          duman, toz ve toprakta: alttan vuran alev ışığı (0 = yok; eksi = parça kendisi ışık alır, gece kenarı ay ışığıyla ağarır) · taşta: altındaki korun süresi (sn)
//   alev ve toprak fıskiyesi (fire, soil): size levhanın enidir; dibi yerdedir, yükselişi dokudadır, out yalnız kaydırır
//   light  yere, ota ve askerlere vuran ışık: k güç, size menzil (m), life ömür, out ileri koşma hızı (m/sn)
//   touch  dalga (yarıçap × r, life sn'de açılır) askere değdiği anda ardında kenar ışığı, silahında kıvılcım     breath ağızdan / borudan çıkan soluk
//   shock  kendi vuruşumuzda m: ekrandaki en büyük yarıçap (yazılmazsa 1,05), h: merkezin yüksekliği (yazılmazsa 0,4)
//   wall   1: parçalar halkanın çevresine eşit ve sıkı dizilir (kor ve toz duvarı)     tan  teğet boyunca hız, m/sn
//   slab   yerden fırlayan kırık toprak levhaları: n tane, halka = yarıçap × spread, heat kor, life sonunda çöker     flag  borunun gösterdiği yere sancak
//   stop   vuruşta sahnenin donması: k saniye
//   must   1: her kademede ve uzakta da oynar              hold   1: vuruşta kalkar                  fol   1: birimi izler
import { COLORS as C, IDS } from './ability_contract.js';

/** Ortak görüntü ömürleri (sn): izin soğuyup silinmesi */
export const LIFE = Object.freeze({ scar: 6, doomScar: 12, dust: 1.5, flash: 0.06, bright: 0.35, cool: 1.65 });
const { scar, doomScar, dust, bright, cool } = LIFE;   // çatlak bright sn parlar, cool sn'de söner (kor toplam 2 sn), yanığı life sonuna kadar kalır
const WARM = 0xffd9a0, SOOT = 0x2e2824, STEAM = 0xb4b8bd, DUST = 1;      // ılık toz ışığı · alevin isi · kaynayan nem · güneş vuran toz (karda ak)

export const RECIPES = {
  // Ses değil hava: yere yakın koşan basınç cephesi otu yatırır, tozu ve yaprağı önüne katar
  warcry: {
    feel: [
      [0, 'dust', { n: 5, m: 0.8, spread: 0.7, out: 0.7, up: 0.3, size: 0.5, life: 0.9, k: 0.5 }],
      [0.2, 'rumble', { k: 0.12, life: 0.25 }],
    ],
    strike: [
      [0, 'surge', { r: 1.04, len: 0, size: 1.05, life: 0.8, color: DUST, heat: 1.62, k: 1.1, must: 1 }],
      [0.07, 'surge', { r: 0.96, len: 0, size: 0.85, life: 0.85, color: DUST, heat: 1.5, k: 1 }],
      [0, 'shock', { k: 1.25, life: 0.62 }],
      [0, 'breath', { n: 6, size: 0.55, out: 8, life: 0.55, k: 0.5 }],
      [0, 'touch', { r: 1.04, life: 0.8, color: 0xffb45a, k: 1 }],
      [0, 'light', { fwd: 1.6, h: 0.7, k: 0.62, size: 11, life: 0.75, out: 13, color: 0xffc27a, must: 1 }],
      [0, 'grass', { r: 1, life: 0.7 }],
      [0.5, 'glint', { dur: 1, color: 0xffe08a }],
      [0, 'rumble', { k: 0.45, life: 0.55 }],
      [0, 'kick', { up: 0.16, out: 60 }],
      // Toz duvarı dalganın ardından kalkar: her sıra bir sonraki yarıçapta, bel boyunda, ışık almış
      [0, 'dust', { n: 18, r: 1, wall: 1, spread: 0.30, out: 11, up: 1.2, size: 1.1, life: 0.9, h: 0.25, color: DUST, heat: -0.6, k: 1.4 }],
      [0.08, 'smoke', { n: 22, r: 1, wall: 1, spread: 0.46, out: 9, up: 1.0, size: 0.9, life: 1.2, h: 0.35, color: DUST, heat: -0.7, k: 1.2 }],
      [0.20, 'smoke', { n: 26, r: 1, wall: 1, spread: 0.72, out: 5, up: 1.0, size: 1.0, life: 1.6, h: 0.4, color: DUST, heat: -0.6, k: 1.0 }],
      [0.38, 'dust', { n: 34, r: 1, wall: 1, spread: 0.96, out: 2.5, up: 0.9, size: 1.8, life: 2.2, h: 0.4, color: DUST, heat: -0.35, k: 1.1 }],
      [0.03, 'blades', { n: 46, r: 1, spread: 0.22, out: 8, up: 2.6 }],
      [0.15, 'blades', { n: 40, r: 1, spread: 0.55, out: 6, up: 2.2 }],
    ],
  },

  shieldwall: {
    feel: [
      [0, 'dust', { n: 4, m: 0.7, spread: 0.7, out: 0.6, up: 0.25, size: 0.45, life: 0.8, k: 0.5 }],
    ],
    strike: [
      [0, 'wall', { dur: 1, must: 1 }],
      [0.15, 'stop', { k: 0.045 }],
      [0, 'light', { fwd: 0.5, h: 2.7, k: 0.7, size: 7, life: 0.30, color: 0xe2ecff }],
      [0.12, 'light', { fwd: 5, h: 1.0, k: 1.7, size: 15, life: 0.45, color: 0xdce8ff }],
      [0, 'sparks', { n: 14, h: 1, fwd: 0.9, up: 0.7, size: 4, k: 1 }],
      [0, 'shake', { k: 0.30 }],
      [0.12, 'slam', { k: 0.35 }],
      [0, 'kick', { up: -0.12, out: 15 }],
      [0.02, 'dust', { n: 12, m: 1.6, spread: 0.7, out: 2.4, up: 0.4, size: 0.7, life: 1, h: 0.15, k: 0.5 }],
      [0.15, 'dust', { n: 20, r: 0.8, wall: 1, spread: 0.45, out: 5, up: 0.4, size: 0.6, life: 0.7, h: 0.1, color: DUST, heat: -0.5, k: 0.8 }],
    ],
  },

  // Toprak patlar, çatlaktan alev dillenir, üstünü is kaplar
  quake: {
    feel: [
      [0, 'dust', { n: 7, m: 1, spread: 0.9, out: 0.8, up: 0.4, size: 0.55, life: 0.9, k: 0.6 }],
      [0.45, 'rumble', { k: 0.2, life: 0.25 }],
    ],
    strike: [
      [0, 'crack', { r: 1.08, life: scar, color: C.ember, heat: bright, glow: cool, must: 1 }],
      [0, 'ring', { r: 1, life: 0.45, color: WARM, heat: 0.7, glow: 1, k: 0.8, must: 1 }],
      [0, 'light', { fwd: 1.4, h: 0.5, k: 1, size: 14, life: 1.1, color: 0xff7a2a, must: 1 }],
      [0, 'flash', { k: 0.32 }],
      [0, 'shock', { k: 0.5, life: 0.35 }],
      [0, 'slam', { k: 0.7 }],
      [0, 'shake', { k: 0.6 }],
      [0, 'rumble', { k: 0.55, life: 0.7 }],
      [0, 'kick', { up: -0.5, out: 34 }],
      [0, 'soil', { n: 16, r: 1, spread: 0.66, out: 1.2, size: 1.6, life: 0.9, heat: 0.7 }],
      [0.02, 'slab', { n: 13, r: 1, spread: 0.86, size: 1.0, life: 1.9, heat: 1.5, must: 1 }],
      [0.02, 'stop', { k: 0.07 }],
      [0, 'fire', { n: 22, r: 1, wall: 1, spread: 0.80, out: 0.7, size: 1.25, life: 0.95, heat: 1, must: 1 }],
      [0.02, 'fire', { n: 13, r: 1, spread: 0.60, out: 0.5, size: 0.8, life: 0.65, heat: 1 }],
      [0.05, 'fire', { n: 8, r: 1, spread: 0.90, out: 0.5, size: 1.9, life: 1.25, heat: 0.95 }],
      [0, 'rock', { n: 20, r: 1, spread: 0.45, out: 2.8, up: 4.8, size: 0.17, life: 5.5, h: 0.1, heat: 0.7 }],
      [0.02, 'dust', { n: 26, r: 1, spread: 0.6, out: 4.2, up: 0.9, size: 0.95, life: dust, h: 0.2, heat: 0.3 }],
      [0.05, 'embers', { n: 34, r: 1, spread: 0.7, up: 2.6 }],
      [0.06, 'chips', { n: 16, k: 1, size: 0.05, h: 0.2 }],
      [0.14, 'smoke', { n: 16, r: 1, wall: 1, spread: 0.84, out: 0.4, up: 1.3, size: 1.0, life: 2.6, h: 0.9, heat: 0.8, color: SOOT, k: 1.2 }],
      [0.50, 'smoke', { n: 14, r: 1, wall: 1, spread: 0.80, out: 0.3, up: 0.9, size: 1.2, life: 3.6, h: 0.4, heat: 0.4, color: SOOT, k: 0.95 }],
    ],
  },

  rally: {
    feel: [
      [0.1, 'dust', { n: 3, m: 0.7, spread: 0.7, out: 0.5, up: 0.25, size: 0.45, life: 0.8, k: 0.4 }],
    ],
    strike: [
      [0, 'shock', { m: 0.42, h: 0.50, k: 1.0, life: 0.42 }],
      [0, 'breath', { n: 7, size: 0.5, out: 9, life: 0.6, k: 0.6 }],
      [0.03, 'flag', { at: 1, m: 1.2, dur: 1, must: 1 }],
      [0.10, 'slab', { at: 1, n: 7, m: 1.15, spread: 1, size: 0.72, dur: 1, heat: 1.3, must: 1 }],
      [0.10, 'crack', { at: 1, m: 1.7, dur: 1, color: C.ember, heat: 4, glow: 1.2, k: 0.9, must: 1 }],
      [0.03, 'light', { at: 1, h: 1.4, k: 1.5, size: 12, life: 1.0, color: 0xffb95e }],
      [0.05, 'ring', { at: 1, m: 3.2, life: 0.5, color: DUST, heat: 0.45, glow: 1, k: 0.6 }],
      [0.05, 'flow', { dur: 0.35, color: C.gold }],
      // Toz ve kor sütunu: dipten kalkar, üst üste binerek yükselir
      [0.03, 'soil', { at: 1, n: 5, m: 0.7, spread: 0.6, out: 0.5, size: 1.5, life: 0.9, heat: -0.4 }],
      [0.03, 'smoke', { at: 1, n: 6, m: 0.6, spread: 0.6, out: 0.35, up: 5.5, size: 0.75, life: 1.3, h: 0.3, color: DUST, heat: -1.0, k: 1.1 }],
      [0.14, 'smoke', { at: 1, n: 6, m: 0.6, spread: 0.6, out: 0.3, up: 4.4, size: 0.85, life: 1.5, h: 0.3, color: DUST, heat: -0.9, k: 1.0 }],
      [0.30, 'smoke', { at: 1, n: 5, m: 0.5, spread: 0.6, out: 0.25, up: 3.2, size: 0.9, life: 1.8, h: 0.3, color: DUST, heat: -0.6, k: 0.8 }],
      [0, 'dust', { at: 1, n: 14, m: 1.6, spread: 0.6, out: 3.0, up: 0.6, size: 0.85, life: 1.3, h: 0.15, color: DUST, heat: -0.5, k: 0.9 }],
      [0.03, 'embers', { at: 1, n: 26, m: 0.7, spread: 0.6, up: 6 }],
      [0.25, 'embers', { at: 1, n: 16, m: 0.6, spread: 0.6, up: 5 }],
      [0, 'blades', { at: 1, n: 18, m: 1.2, spread: 0.6, out: 2.6, up: 3 }],
      [0, 'rumble', { k: 0.22, life: 0.4 }],
      [0, 'kick', { up: 0.06, out: 25 }],
    ],
  },

  breach: {
    feel: [
      [0, 'dust', { n: 8, m: 1, spread: 0.8, out: 1.4, up: 0.5, size: 0.6, life: 0.9, k: 0.7 }],
    ],
    strike: [
      [0, 'trail', { len: 1, m: 0.65, life: scar, color: 0x4a3420, k: 1, must: 1 }],
      [0, 'wake', { dur: 1, color: C.white }],
      [0, 'shake', { k: 0.22 }],
      [0, 'slam', { k: 0.18 }],
      [0, 'kick', { up: 0.2, out: 60 }],
      [0, 'light', { fwd: 6, h: 1.3, k: 2.2, size: 20, life: 0.6, out: 24, color: 0xffe2c0 }],
      [0, 'soil', { n: 9, fwd: 7.5, m: 2.5, spread: 1, wall: 1, out: 1.4, size: 1.9, life: 0.6, k: 1.3 }],
      [0, 'dust', { n: 14, fwd: 7, m: 2.3, spread: 1, wall: 1, out: 1.8, up: 1.0, size: 0.95, life: 0.75, h: 0.25, color: DUST, heat: -0.6, k: 1.25 }],
      [0, 'blades', { n: 34, fwd: 6.5, m: 2, spread: 1, out: 2.5, up: 3.6 }],
      [0, 'dust', { n: 16, m: 1.2, spread: 0.7, out: 3.2, up: 0.7, size: 0.9, life: 1.2, h: 0.15, color: DUST, heat: -0.3, k: 1 }],
    ],
  },

  spear: {
    feel: [
      [0, 'tip', { hold: 1, dur: 1, color: C.bolt }],
      [0, 'dust', { n: 3, m: 0.7, spread: 0.7, out: 0.4, up: 0.2, size: 0.4, life: 0.7, k: 0.4 }],
    ],
    // Patlama çoğu kez 20 m ötededir: parçalar uzaktan okunacak boydadır. Toprak fışkırır, yıldırımın kaynattığı nem buğu olur
    strike: [
      [0, 'streak', { h: 1.4, len: 1, m: 0.16, life: 0.45, color: C.bolt, heat: 1.6, glow: 1, must: 1 }],
      [0, 'trail', { len: 1, m: 0.3, life: 2.4, color: 0x2c2a30, k: 0.7 }],
      [0, 'kick', { up: 0.14, out: 25 }],
      [0.03, 'bolt', { at: 1, m: 0.95, size: 14, life: 0.42, color: C.bolt, heat: 1.9, glow: 1, must: 1 }],
      [0.03, 'spear', { at: 1, size: 1.25, life: 5, heat: 1, color: C.bolt, must: 1 }],
      [0.03, 'crack', { at: 1, r: 1.1, life: scar, color: 0x9cc6ff, heat: bright, glow: 1.2, k: 1, must: 1 }],
      [0.03, 'slab', { at: 1, n: 12, r: 1, spread: 0.92, size: 1.15, life: 3.2, heat: 1.6, must: 1 }],
      [0.03, 'stop', { at: 1, k: 0.06 }],
      [0.03, 'arc', { at: 1, r: 1.55, h: 0.1, len: 0, size: 0.38, life: 0.48, color: C.bolt, heat: 1.5, must: 1 }],
      [0.03, 'light', { at: 1, h: 3.2, k: 7, size: 34, life: 0.18, color: 0xb4d0ff, must: 1 }],
      [0.03, 'light', { at: 1, h: 1.0, k: 2.2, size: 16, life: 0.6, color: 0x9cc4ff }],
      [0.03, 'ring', { at: 1, r: 1.05, life: 0.45, color: 0xc8dcff, heat: 1.1, glow: 1, must: 1 }],
      [0.03, 'surge', { at: 1, r: 1.7, len: 0, size: 1.3, life: 0.6, color: DUST, heat: 1, k: 1, must: 1 }],
      [0.03, 'shock', { at: 1, r: 2.4, k: 1.1, life: 0.4 }],
      [0.03, 'flash', { at: 1, k: 0.55 }],
      [0.03, 'shake', { at: 1, k: 0.5 }],
      [0.03, 'slam', { at: 1, k: 0.35 }],
      [0.03, 'rumble', { at: 1, k: 0.9, life: 0.6 }],
      [0.03, 'sparks', { at: 1, n: 40, h: 0.5, up: 1, size: 8, k: 1 }],
      [0.03, 'soil', { at: 1, n: 8, r: 1, spread: 0.22, out: 0.7, size: 5.2, life: 1.45, heat: -1.0, k: 1.5, must: 1 }],
      [0.03, 'soil', { at: 1, n: 11, r: 1, spread: 0.70, out: 2.2, size: 2.7, life: 1.05, heat: -0.7, k: 1.4 }],
      [0.03, 'fire', { at: 1, n: 5, r: 1, spread: 0.30, out: 0.8, size: 1.0, life: 0.5, heat: 0.9 }],
      [0.03, 'rock', { at: 1, n: 18, r: 1, spread: 0.3, out: 3.0, up: 5.8, size: 0.19, life: 5, h: 0.1 }],
      [0.04, 'dust', { at: 1, n: 26, r: 1, wall: 1, spread: 0.5, out: 6, up: 0.9, size: 1.4, life: dust, h: 0.3, color: DUST, heat: -0.5, k: 1.1 }],
      [0.05, 'blades', { at: 1, n: 30, r: 1, spread: 0.5, out: 5, up: 3.6 }],
      [0.08, 'smoke', { at: 1, n: 11, r: 1, spread: 0.35, out: 0.6, up: 3.6, size: 1.4, life: 2.2, h: 0.5, color: STEAM, heat: -0.6, k: 1 }],
      [0.16, 'smoke', { at: 1, n: 8, r: 1, spread: 0.4, out: 0.3, up: 1.1, size: 1.3, life: 2.8, h: 0.5, k: 0.8 }],
      [0.05, 'crackle', { at: 1, life: 1, color: C.bolt }],
    ],
  },

  banner: {
    feel: [
      [0, 'dust', { n: 4, m: 0.7, spread: 0.7, out: 0.6, up: 0.3, size: 0.45, life: 0.8, k: 0.5 }],
    ],
    strike: [
      [0, 'plant', { dur: 1 }],
      [0.11, 'stop', { k: 0.04 }],
      [0, 'light', { fwd: 1.8, h: 0.9, k: 0.35, size: 8, life: 0.5, color: C.gold }],
      [0, 'shake', { k: 0.3 }],
      [0, 'slam', { k: 0.35 }],
      [0, 'rumble', { k: 0.25, life: 0.35 }],
      [0, 'kick', { up: -0.2, out: 15 }],
      [0, 'soil', { n: 4, fwd: 2.2, m: 0.6, spread: 0.6, out: 0.4, size: 0.9, life: 0.75 }],
      [0, 'chips', { n: 8, k: 0.8, size: 0.045, h: 0.15 }],
      [0, 'dust', { n: 20, r: 1, spread: 0.12, out: 4, up: 0.7, size: 0.75, life: 1.3, h: 0.15, k: 0.8 }],
      [0.05, 'blades', { n: 22, r: 1, spread: 0.3, out: 4, up: 1.8 }],
    ],
  },

  doom: {
    feel: [
      [0, 'darken', { k: 0.36, hold: 1 }],
      [0, 'rumble', { k: 0.3, life: 1.1 }],
      [0, 'dust', { n: 12, m: 1.8, spread: 0.9, out: -0.6, up: 0.9, size: 0.7, life: 1.2, k: 0.7 }],
      [0.35, 'tip', { hold: 1, dur: 1, color: C.bolt }],
      [0.45, 'dust', { n: 12, m: 3, spread: 1, out: -1.6, up: 0.8, size: 0.7, life: 1, k: 0.6 }],
      [0.72, 'gok', { life: 0.34, color: C.bolt, must: 1 }],
      [0.72, 'light', { fwd: 1.2, h: 2, k: 0.8, size: 16, life: 0.3, color: 0xb8d6ff }],
      [0.72, 'shake', { k: 0.25 }],
    ],
    strike: [
      [0, 'flash', { k: 0.34 }],
      [0, 'shock', { k: 1, life: 0.6 }],
      [0, 'slam', { k: 1 }],
      [0, 'shake', { k: 0.8 }],
      [0, 'rumble', { k: 1, life: 1.4 }],
      [0, 'kick', { up: -0.7, out: 70 }],
      [0, 'light', { fwd: 1.6, h: 0.6, k: 1.3, size: 20, life: 2, color: 0xff7a2a, must: 1 }],
      [0, 'crack', { band: 1, r: 1.1, life: doomScar, color: C.ember, heat: bright, glow: cool, must: 1 }],
      [0, 'ring', { band: 1, r: 1, life: 0.5, color: WARM, heat: 0.7, glow: 1, k: 0.8, must: 1 }],
      [0, 'soil', { n: 9, band: 1, r: 1, spread: 0.7, out: 1.4, size: 1.6, life: 0.95, heat: 0.8 }],
      [0, 'fire', { n: 18, band: 1, r: 1, wall: 1, spread: 0.84, out: 0.7, size: 1.2, life: 0.95, heat: 0.95, must: 1 }],
      [0.02, 'slab', { n: 11, band: 1, r: 1, spread: 0.94, size: 1.1, life: 1.9, heat: 1.6, must: 1 }],
      [0, 'rock', { n: 14, band: 1, r: 1, spread: 0.6, out: 3, up: 6.5, size: 0.23, life: 7, h: 0.1, heat: 0.8 }],
      [0.06, 'dust', { n: 18, band: 1, r: 1, wall: 1, spread: 0.76, out: 2.4, up: 0.9, size: 1.0, life: 1.5, h: 0.3, heat: 0.35 }],
      [0.17, 'crack', { band: 2, r: 1.06, life: doomScar, color: C.ember, heat: bright, glow: cool, must: 1 }],
      [0.17, 'ring', { band: 2, r: 1, life: 0.5, color: WARM, heat: 0.7, glow: 1, k: 0.8, must: 1 }],
      [0.17, 'soil', { n: 11, band: 2, r: 1, spread: 0.85, out: 1.2, size: 2.1, life: 1.05, heat: 0.8 }],
      [0.17, 'fire', { n: 30, band: 2, r: 1, wall: 1, spread: 0.88, out: 0.6, size: 1.75, life: 1.15, heat: 1, must: 1 }],
      [0.20, 'fire', { n: 14, band: 2, r: 1, spread: 0.74, out: 0.5, size: 1.1, life: 0.8, heat: 1 }],
      [0.19, 'slab', { n: 14, band: 2, r: 1, spread: 0.94, size: 1.35, life: 2.0, heat: 1.6, must: 1 }],
      [0.17, 'rock', { n: 14, band: 2, r: 1, spread: 0.8, out: 2, up: 5.5, size: 0.21, life: 7, h: 0.1, heat: 0.7 }],
      [0.23, 'dust', { n: 24, band: 2, r: 1, wall: 1, spread: 0.82, out: 2.2, up: 1.0, size: 1.2, life: 1.7, h: 0.35, heat: 0.35 }],
      [0.17, 'shake', { k: 0.3 }],
      [0.34, 'crack', { band: 3, r: 1.04, life: doomScar, color: C.ember, heat: bright, glow: cool, must: 1 }],
      [0.34, 'ring', { band: 3, r: 1, life: 0.65, color: WARM, heat: 0.8, glow: 1, k: 0.8, must: 1 }],
      [0.34, 'soil', { n: 10, band: 3, r: 1, spread: 0.9, out: 1, size: 2.4, life: 1.1, heat: 0.8 }],
      [0.34, 'fire', { n: 40, band: 3, r: 1, wall: 1, spread: 0.92, out: 0.5, size: 2.1, life: 1.35, heat: 1, must: 1 }],
      [0.38, 'fire', { n: 12, band: 3, r: 1, spread: 0.96, out: 0.4, size: 3.0, life: 1.7, heat: 0.95 }],
      [0.36, 'slab', { n: 16, band: 3, r: 1, spread: 0.95, size: 1.6, life: 2.2, heat: 1.6, must: 1 }],
      [0.34, 'rock', { n: 12, band: 3, r: 1, spread: 0.9, out: 1.6, up: 4.6, size: 0.2, life: 7, h: 0.1, heat: 0.5 }],
      [0.4, 'dust', { n: 32, band: 3, r: 1, wall: 1, spread: 0.88, out: 2.2, up: 1.2, size: 1.4, life: 1.9, h: 0.4, heat: 0.35 }],
      [0.34, 'shake', { k: 0.2 }],
      [0.12, 'embers', { n: 40, band: 1, r: 1, spread: 0.8, up: 3 }],
      [0.36, 'embers', { n: 60, band: 2, r: 1, spread: 0.9, up: 3.2 }],
      [0.24, 'smoke', { n: 14, band: 2, r: 1, wall: 1, spread: 0.92, out: 0.4, up: 1.0, size: 1.2, life: 2.4, h: 0.7, heat: 0.8, color: SOOT, k: 0.9 }],
      [0.46, 'smoke', { n: 24, band: 3, r: 1, wall: 1, spread: 0.96, out: 0.3, up: 1.2, size: 1.6, life: 3.0, h: 1.1, heat: 0.8, color: SOOT, k: 0.95 }],
      [0.9, 'smoke', { n: 18, band: 3, r: 1, spread: 0.7, out: 0.4, up: 0.8, size: 1.5, life: 4, h: 0.5, heat: 0.3, k: 0.6 }],
      [1.6, 'smoke', { n: 12, band: 2, r: 1, spread: 0.7, out: 0.2, up: 0.7, size: 1.3, life: 4, h: 0.3, k: 0.45 }],
    ],
  },
};

// ---------------------------------------------------------------- derleme

/** Türler. İlk üçü vfx_mat.js'in, PROP vfx_esya.js'in işlevlerine gider; EXTRA'yı vfx.js kendi oynatır. */
export const GROUND = ['crack', 'ring', 'trail'];
export const AIR = ['sound', 'cone', 'bolt', 'streak', 'arc', 'surge'];
export const SMOKE = ['smoke', 'fire', 'dust', 'soil'];
export const PROP = ['rock', 'spear', 'slab'];
export const EXTRA = ['flash', 'shock', 'shake', 'rumble', 'kick', 'sparks', 'chips', 'darken', 'grass', 'glint', 'wall', 'flow', 'wake', 'crackle', 'tip', 'plant', 'light', 'slam', 'blades', 'embers', 'touch', 'breath', 'gleam', 'flag', 'stop', 'gok'];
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
