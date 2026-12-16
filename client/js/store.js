// Kule İttifakı — Blitz Kıta Paylaşımlı İstemci Durumu
export const IS_MOBILE =
  typeof window !== 'undefined' &&
  (!!window.__IS_MOBILE_APP__ ||
    window.matchMedia?.('(pointer: coarse)')?.matches ||
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || ''));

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
  regiments: [],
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
  selectedRegimentId: null,

  // 1v1 Yapı aracı kodu: 0=yok, 1..6=duvar/kule kademeleri, 11..17=2x2 kamplar
  tool: 0,

  lastSrvTs: 0,
  lastDtMs: 500,
  manifest: null,
  continent3d: null,

  // Aksiyonlar (main.js bağlar)
  claimSlot: () => {},
  buildBatch: () => {},
  buildCamp: () => {},
  upgradeCell: () => {},
  removeCell: () => {},
  moveRegiment: () => {},
  upgradeCastle: () => {},
  setStance: () => {},
  setTool: () => {},
  closeTray: () => {},
  onZoneSelected: () => {},
  onToast: () => {},
  haptic: () => {},
};
