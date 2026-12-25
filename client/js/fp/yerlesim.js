// Komutan gözü — yapıların çevresi: kuşbakışıyla aynı liste (../cevre.js). Yalnız yapı ya da in değişince yeniden çıkar.
//   cevre(ctx, st) → { v, liste, yer, kalkan }   v: sürüm · liste: [{ ad, x, z, ownerId, f }] · yer: yapıların kendi zemini [{ ad, x, z }]
//   kalkan: üstüne yapı kurulmuş bölge süsleri [{ x, z, r }] (kayalar.js çizmez, motion.js çarpmaz)
import { susler, yerlesim } from '../cevre.js';
import { iso } from '../iso.js';
import { grid2x, grid2z, lx2x, ly2z } from './coords.js';

const R2 = Math.SQRT1_2, SAVUNMA = { 3: 'def_archer', 4: 'def_fire', 5: 'def_double', 6: 'def_catapult' };
const son = { v: 0, imza: null, liste: [], yer: [], gizli: new Set(), kalkan: [] };

export function cevre(ctx, st) {
  const S = st?.structures || [], D = st?.wolfDens || [];
  let k = S.length * 31 + D.length;
  for (let i = 0; i < S.length; i++) { const s = S[i]; k = (Math.imul(k, 31) + s.id * 7 + s.code * 131 + (s.level || 1) + s.gx * 1009 + s.gy * 9176) | 0; }
  for (let i = 0; i < D.length; i++) k = (Math.imul(k, 31) + (D[i].dead ? 1 : 0)) | 0;
  if (ctx.store.bitki) k = (k ^ 0x5bd1) | 0;
  if (k === son.imza) return son;
  son.imza = k; son.v++;
  const sc = ctx.store.scene, blok = (x, y) => ctx.ground?.blocked?.(grid2x(x, y), grid2z(x, y)) || false;
  const engel = sc?._isTerrainBlocked ? (x, y) => { const p = iso(x, y); return sc._isTerrainBlocked(p.x, p.y); } : blok;
  const bolge = sc?.hitTestZone ? (x, y) => { const p = iso(x, y); return sc.hitTestZone(p.x, p.y); } : null;
  const inler = D.map((d) => { const x = lx2x(d.wx), z = ly2z(d.wy); return { id: d.z, gx: (x + z) * R2, gy: (z - x) * R2, x, z, olu: d.dead }; });
  son.gizli = new Set(inler.filter((n) => S.some((s) => Math.hypot(s.gx - n.gx, s.gy - n.gy) < 2.6)).map((n) => n.id));      // harabenin üstüne karakol kurulmuş
  const sus = susler(ctx.store.continent?.zones, (z) => { const x = lx2x(z.cx), y = ly2z(z.cy); return [(x + y) * R2, (y - x) * R2]; }), L = yerlesim(S, engel, inler, bolge, sus, ctx.store.bitki);
  son.kalkan = sus.filter((u) => !L.some((e) => e.sus && e.gx === u.gx && e.gy === u.gy)).map((u) => ({ x: grid2x(u.gx, u.gy), z: grid2z(u.gx, u.gy), r: u.r }));
  son.liste = L.filter((e) => !e.sus).map((e) => ({ ad: e.ad, x: grid2x(e.gx, e.gy), z: grid2z(e.gx, e.gy), ownerId: e.ownerId, f: e.f }));
  son.yer = [...inler.map((n) => ({ ad: n.olu ? 'yer_den_ruined' : 'yer_den', x: n.x, z: n.z })),
    ...S.filter((s) => s.code === 99 || SAVUNMA[s.code]).map((s) => ({ ad: s.code === 99 ? `yer_tower_${Math.min(5, Math.max(1, s.level || 1))}` : `yer_${SAVUNMA[s.code]}`, x: grid2x(s.gx, s.gy), z: grid2z(s.gx, s.gy) })),
    ...S.filter((s) => s.code >= 11 && s.code <= 17).map((s) => ({ ad: (s.level || 1) < 3 || s.code === 16 ? 'yer_kamp_1' : 'yer_kamp_2', x: grid2x(s.gx + 0.5, s.gy + 0.5), z: grid2z(s.gx + 0.5, s.gy + 0.5) }))];
  return son;
}
/** Sahne kapandı: sonraki maçta baştan */
export const cevreSil = () => { son.imza = null; son.liste = []; son.yer = []; son.gizli.clear(); son.kalkan = []; };
/** (x, z) noktasındaki süs, üstüne yapı kurulduğu için kalkmış mı */
export const kalkti = (x, z) => { for (const u of son.kalkan) if (Math.hypot(u.x - x, u.z - z) < u.r + 0.6) return true; return false; };
