// Komutan yetenekleri — istemcinin ortak adları (docs/YETENEK_SOZLESMESI.md). Yalnız ad ve tuş taşır.
// Süre, hasar, yarıçap burada YAZMAZ: hepsi sunucudan gelir (store.config.heroAbilities.commander[kimlik] ← server/heroes/commander.js).
export const HERO = 'commander';

/** Çubuk sırası: 5 temel + 2 taktik + 1 ulti */
export const BASIC = Object.freeze(['warcry', 'shieldwall', 'quake', 'rally', 'breach']);
export const TACTIC = Object.freeze(['spear', 'banner']);
export const ULT = 'doom';
export const IDS = Object.freeze([...BASIC, ...TACTIC, ULT]);
export const ULT_MAX = 100;

/** Göz modu tuşları (e.code). Fare: 3 = birinci yan tuş (geri), 4 = ikinci yan tuş (ileri) */
export const FP_KEYS = Object.freeze({ KeyQ: 'warcry', KeyE: 'shieldwall', KeyR: 'quake', KeyF: 'rally', KeyG: 'breach', KeyV: 'spear', KeyZ: 'banner', KeyX: 'doom' });
export const FP_MOUSE = Object.freeze({ 3: 'spear', 4: 'banner' });
export const FP_CAPS = Object.freeze({ warcry: 'Q', shieldwall: 'E', quake: 'R', rally: 'F', breach: 'G', spear: 'V', banner: 'Z', doom: 'X' });
/** Kuşbakışı tuşları (e.key küçük harf); V, Z, X, C orada asker emridir */
export const RTS_KEYS = Object.freeze({ f: 'warcry', h: 'shieldwall', t: 'quake', y: 'rally', g: 'breach', j: 'spear', k: 'banner', u: 'doom' });

/** El klipleri (fp_rider.kfp). Mızrak üç parçadır: kaldırış, omuzda bekleme (döngü), atış */
export const CLIPS = Object.freeze({
  warcry: 'roarRaise', shieldwall: 'shieldBash', quake: 'quakeSlam', rally: 'hornBlow', breach: 'chargeCouch',
  spear: 'spearReady', spearHold: 'spearHold', spearThrow: 'spearThrow', banner: 'bannerPlant', doom: 'doomRear',
});

/** Onay gecikirse elin tepede bekleyeceği en uzun süre (sn) */
export const APEX_HOLD = 0.09;
/** Ultinin üç dalgası arasındaki görüntü aralığı (sn) */
export const DOOM_STEP = 0.17;
/** Renkler: vuruş kimliği */
export const COLORS = Object.freeze({ gold: 0xffc65a, steel: 0x8fc4ff, ember: 0xff6a1e, white: 0xf2f6ff, bolt: 0xa9d4ff, foe: 0xff4a34 });
