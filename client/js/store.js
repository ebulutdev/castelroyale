// Kule İttifakı — Blitz Kıta Paylaşımlı İstemci Durumu
export const IS_MOBILE =
  typeof window !== 'undefined' &&
  (!!window.__IS_MOBILE_APP__ ||
    window.matchMedia?.('(pointer: coarse)')?.matches ||
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || ''));

/** Harita dokusu anahtarı: farklı haritaların karoları Phaser önbelleğinde çakışmasın */
export const mapKey = (k, mapId = store.mapId) => `${mapId}_${k}`;

// Dokuya yazılacak tuval işlemcide boyanır: ekran kartında boyanan tuvalin her aktarımı ekran kartı sürecini ~80 ms tutuyordu
export const TUVAL = { willReadFrequently: true };

export const store = {
  profile: null,
  continentId: null,
  inviteCode: null,
  continent: null,
  config: null,
  myPlayerId: null,
  mode: 'landing',
  slots: new Array(8).fill(null),
  zoneOwners: [],
  contestedZones: [],
  players: {},
  structures: [],
  units: [],
  wolfDens: [],
  alliances: [],
  allianceProposals: [],
  mountains: [],
  unitStats: null,
  season: 'spring',
  seasonProgress: 0,
  elapsed: 0,
  timeLeft: 720,
  peaceLeft: 60,
  matchDur: 720,
  lakesFrozen: false,
  stormRing: 0,
  leaderId: null,
  selectedZoneId: null,
  selectedUnitIds: new Set(),
  // Varsayılan 'pan' = parmakla / fareyle haritayı serbestçe sağa-sola kaydır!
  // 'box' = tek seferlik birleşik kutu seçimi (asker + yapı), bırakınca otomatik 'pan'a döner!
  selectMode: 'pan',
  // Yapı geri dönüşüm / yıkım modu (%50 iade, tekli & çoklu seçim)
  demolishMode: false,
  // Ana Kale Toplanma Sancağı (Rally Pennant) taşıma modu
  rallyPlacementMode: false,
  selectedStructIds: new Set(),
  // Birleşik kutu hem asker hem yapı yakalarsa hangi alt çubuğun önde olduğu: 'units' | 'structs'
  activeSelTab: 'units',

  // 1v1 Yapı aracı kodu: 0=yok, 1..6=duvar/kule kademeleri, 11..17=2x2 kamplar
  tool: 0,

  lastSrvTs: 0,
  lastDtMs: 500,
  manifest: null,
  continent3d: null,            // etkin haritanın Blender karo meta'sı
  mapId: 'm8',                  // etkin harita (m2/m3/m6/m8) — doku anahtarlarının ön eki
  continent3dByMap: {},         // mapId -> meta (yüklenenler önbellekte)
  bitki: null,                  // (gx, gy) → haritada ağaç ya da kaya var mı (bitki.js)

  // Aksiyonlar (main.js bağlar)
  claimSlot: () => {},
  buildBatch: () => {},
  buildCamp: () => {},
  upgradeCell: () => {},
  removeCell: () => {},
  removeBatch: () => {},
  moveRegiment: () => {},
  commandUnits: () => {},
  stopUnits: () => {},
  assignSquad: () => {},
  upgradeCastle: () => {},
  setStance: () => {},
  setRallyPoint: () => {},
  buyBanner: () => {},
  proposeAlliance: () => {},
  respondAlliance: () => {},
  breakAlliance: () => {},
  openAllianceModal: () => {},
  onDiplomacyEvent: () => {},
  placeTrap: () => {},
  reformUnits: () => {},
  setRallyMode: () => {},
  setTool: () => {},
  setSelectMode: () => {},
  setDemolishMode: () => {},
  structRefund: () => ({ gold: 0, wood: 0 }),
  closeTray: () => {},
  onSelectionChanged: () => {},
  onDemolishChanged: () => {},
  onWolfRaid: () => {},
  onUnderAttack: () => {},
  onStructFall: () => {},
  onHeroDown: () => {},
  onFoeUlt: () => {},        // başkasının komutanı Kıyamet Darbesi'ne hazırlanıyor ('cast' olayı)
  onZoneChanged: () => {},
  onFinale: () => {},
  finale: false,
  abilityAim: null,          // nişan alınan komutan yeteneği (heroBar.js)
  castAbility: () => {},
  abilityHint: null,               // üstüne gelinen yetenek düğmesi (heroBar.js yazar, scene/nisan.js gösterir)
  cancelAbilityAim: () => {},
  onToast: () => {},
  haptic: () => {},
};
