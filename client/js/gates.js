// Karakol kilidi: ayaktaki düşman karakolunun arkasına (kaleye daha yakın bölgeye) geçilmez. Kuralı ve listeyi sunucu kurar
// (server/blitz.js → _turf); istemci onu yalnız yol çizgisinde (scene/rota.js) ve komutan gözünde (fp/motion.js) uygular.
import { store } from './store.js';

let list = null, zones = 0, table = null, locked = null;

/** Kapalı geçiş tablosu: [a * bölge sayısı + b] = 1 ise a'dan b'ye geçilmez; kilit yoksa null */
export function gateTable() {
  const me = store.players?.[store.myPlayerId], now = (me && store.gates?.[me.teamId]) || null, n = store.continent?.zones?.length || 0;
  if (now === list && n === zones) return table;
  list = now; zones = n; table = locked = null;
  if (!now?.length || !n) return null;
  table = new Uint8Array(n * n); locked = new Uint8Array(n);
  for (let i = 0; i < now.length; i += 2) { table[now[i] * n + now[i + 1]] = 1; locked[now[i]] = 1; }
  return table;
}

/** Bölgede içeriye geçişi kapatan bir karakol var mı */
export const zoneLocked = (z) => !!gateTable() && locked[z] === 1;
