// Ağ katmanı ile Phaser sahnesi arasında paylaşılan durum.
export const IS_MOBILE =
  typeof window !== 'undefined' &&
  (!!window.__IS_MOBILE_APP__ ||
    window.matchMedia?.('(pointer: coarse)')?.matches ||
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || ''));

export const store = {
  myTeam: null,
  roomCode: null,
  config: null,
  state: null,
  seq: 0,
  shots: [], // [takımIndex, hedefId]
  manifest: null,
  tap: () => {},
  send: () => {},
  tool: 0, // kutulardan seçilen bariyer kademesi (0: seçili değil)
  setDivider: () => {},
  onMode: null,
};

export const other = (t) => (t === 'red' ? 'blue' : 'red');
