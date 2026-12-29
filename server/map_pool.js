// Harita havuzu: her oyuncu sayısının asıl haritası (client/assets, git'te) + map_pool.json'daki çeşitler.
// Çeşitlerin ağır dosyaları git dışında, MAP_ASSETS_DIR klasöründedir (boşsa <proje>/map_assets); düzeni:
//   assets/continent_<id>/…   kuşbakışı karoları        assets/fp/map_<id>*, set_<id>.json, bitki_<id>.json   komutan gözü
// Tek dosyası bile eksik, boş ya da başka seed'le çizilmiş çeşit havuza girmez; oyun kalan tam haritalarla sürer.
// Eksik haritaya sunucu çalışırken yeniden bakılır (tazele): çizimi biten harita havuza girer ve ilk kurulan odada oynanır.
//   MAP_ID=m8b npm start → bütün 8 kişilik odalar o haritada      adreste ?map=m8b → yalnız o kişinin kurduğu oda
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { MAP_SIZES, getLayout } = require('./worldgen');
const LISTE = require('./map_pool.json');

const KOK = path.resolve(process.env.MAP_ASSETS_DIR || path.join(__dirname, '..', 'map_assets')), VARLIK = path.join(KOK, 'assets');
const MEVSIMLER = ['spring', 'summer', 'autumn', 'frost', 'winter'];
const engelYolu = (m) => path.join(__dirname, `terrain_obstacles_${m.id}_${m.seed}.json`);
/** Haritanın komutan gözü dosyalarının klasörü: çeşitlerinki git dışında, asıl haritalarınki client/assets'te */
const fpKlasoru = (id) => (LISTE.some((m) => m.id === id) ? path.join(VARLIK, 'fp') : path.join(__dirname, '..', 'client', 'assets', 'fp'));
const dolu = (p) => { try { const s = fs.statSync(p); return s.isFile() && s.size > 0; } catch { return false; } };

/** Çeşidin komutan gözü dosyaları ve meta.json'da yazan bütün karoları (assets klasörüne göre) */
const gozDosyalari = (m) => [`map_${m.id}.kfp`, `set_${m.id}.json`, `bitki_${m.id}.json`, ...MEVSIMLER.flatMap((s) => [`map_${m.id}_${s}.kfp`, `map_${m.id}_${s}.webp`])].map((f) => `fp/${f}`);
const karoDosyalari = (meta) => [...Object.values(meta.seasons || {}), ...Object.values(meta.nights || {})]
  .flatMap((r) => [r.overview, r.overviewSmall, ...[...(r.tiles || []), ...(r.mid?.tiles || [])].filter((t) => !t.empty).map((t) => t.file)]).map((u) => String(u).replace(/^assets\//, ''));

/** Çeşidin eksik ya da boş dosyaları (boş dizi = hazır). Gece resmi zorunlu değil: yoksa istemci gündüzü karartır. */
function eksikler(m, varlik = VARLIK, engel = engelYolu(m)) {
  const yok = [], bak = (yol) => { if (!dolu(path.join(varlik, yol))) yok.push(yol); };
  if (!dolu(engel)) yok.push(path.basename(engel));
  gozDosyalari(m).forEach(bak);
  let meta;
  try { meta = JSON.parse(fs.readFileSync(path.join(varlik, `continent_${m.id}`, 'meta.json'), 'utf8')); } catch { return [...yok, `continent_${m.id}/meta.json`]; }
  if (meta.seed !== m.seed) yok.push(`meta.json başka seed'e ait (${meta.seed})`);
  for (const s of MEVSIMLER) if (!meta.seasons?.[s]) yok.push(`${s} resmi`);
  karoDosyalari(meta).forEach(bak);
  return yok;
}

const OTURMA_MS = 15_000;      // son dosyası bundan yeni yazılmış harita hâlâ çiziliyor sayılır (yarım yazılmış dosya da doludur)
/** eksikler() ile aynı koşullar, sunucuyu bekletmeden: ilk eksikte durur. true = harita tam ve çizimi bitmiş */
async function tamam(m, varlik, engel, simdi, oturma = OTURMA_MS) {
  const bak = async (p) => { const s = await fs.promises.stat(p); if (!s.isFile() || !s.size || simdi - s.mtimeMs < oturma) throw new Error(p); };
  try {
    const p = path.join(varlik, `continent_${m.id}`, 'meta.json');
    await bak(p); await bak(engel);
    const meta = JSON.parse(await fs.promises.readFile(p, 'utf8'));
    if (meta.seed !== m.seed || MEVSIMLER.some((s) => !meta.seasons?.[s])) return false;
    for (const f of [...gozDosyalari(m), ...karoDosyalari(meta)]) await bak(path.join(varlik, f));
    return true;
  } catch { return false; }
}

/**
 * Çeşitlerin hazır/eksik kaydı. hazir: oynanabilenler (liste sırasında), katilan: sunucu açıldıktan sonra tamamlananlar (geliş sırasında).
 * tazele(): eksiklere en sık 30 saniyede bir yeniden bakar; hazır haritaya bir daha bakmaz. Diski arka planda okur, çağıranı bekletmez.
 */
function kayitKur(liste = LISTE, varlik = VARLIK, engel = engelYolu, ara = 30_000) {
  const eksik = new Map(liste.map((m) => [m.id, eksikler(m, varlik, engel(m))])), hazir = liste.filter((m) => !eksik.get(m.id).length), katilan = [];
  let son = Date.now(), bakiyor = null;
  const tazele = (simdi = Date.now()) => {
    if (bakiyor || simdi - son < ara || hazir.length === liste.length) return bakiyor;
    son = simdi;
    bakiyor = (async () => {
      for (const m of liste) {
        if (hazir.includes(m) || !(await tamam(m, varlik, engel(m), simdi))) continue;
        eksik.set(m.id, []);
        hazir.push(m); hazir.sort((a, b) => liste.indexOf(a) - liste.indexOf(b));
        katilan.push(m.id);
        console.log(`[harita] ${m.id} tamamlandı, havuza girdi`);
      }
    })().finally(() => { bakiyor = null; });
    return bakiyor;
  };
  return { eksik, hazir, katilan, tazele };
}

const KAYIT = kayitKur(), { eksik: EKSIK, hazir: HAZIR, katilan: KATILAN, tazele } = KAYIT;
const asil = (players) => { const L = getLayout(players); return { id: L.mapId, players: L.players, seed: L.seed, stil: 'klasik' }; };
const havuz = (players) => { const a = asil(players); return [a, ...HAZIR.filter((m) => m.players === a.players)]; };
/** Hazır haritalar içinde id'yi arar; players verilirse boyu da tutmalı */
const haritaBul = (id, players = null) => (id && (players ? havuz(players) : MAP_SIZES.flatMap(havuz)).find((m) => m.id === id)) || null;

/** Tekrarsız torba: havuzdaki her harita birer kez çıkmadan hiçbiri yinelenmez; yeni torba son oynananla başlamaz.
 *  Sunucu çalışırken tamamlanan harita (katilan) o boydaki her torbada bir kez en öne geçer. */
class Torba {
  constructor(liste = havuz, katilan = KATILAN) { this.liste = liste; this.katilan = katilan; this.t = new Map(); }

  cek(players, kim, sabit = null) {
    const hepsi = this.liste(players), s = hepsi.find((m) => m.id === sabit) || hepsi.find((m) => m.id === process.env.MAP_ID);
    if (s) return s;
    const a = `${kim}:${players}`;
    let t = this.t.get(a);
    if (!t) {
      if (this.t.size >= 5000) this.t.delete(this.t.keys().next().value);      // en eski torba unutulur
      this.t.set(a, t = { sira: [], son: null, gorulen: 0 });
    }
    if (!t.sira.length) {
      t.sira = [...hepsi];
      for (let i = t.sira.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [t.sira[i], t.sira[j]] = [t.sira[j], t.sira[i]]; }
      if (t.sira.length > 1 && t.sira[0].id === t.son) t.sira.push(t.sira.shift());
    }
    for (; t.gorulen < this.katilan.length; t.gorulen++) {
      const yeni = hepsi.find((x) => x.id === this.katilan[t.gorulen]);
      if (yeni) t.sira = [yeni, ...t.sira.filter((x) => x.id !== yeni.id)];
    }
    const m = t.sira.shift();
    t.son = m.id;
    return m;
  }
}

/** Açılışta bir kez: hangi haritalar oynanıyor, hangisi neden dışarıda */
function rapor() {
  const out = [`[harita] havuz: ${MAP_SIZES.map((n) => havuz(n).map((m) => m.id).join(' ')).join(' | ')}`];
  for (const [id, yok] of EKSIK) if (yok.length) out.push(`[harita] ${id} havuza alınmadı, ${yok.length} dosya eksik (ilki: ${yok[0]})`);
  if (process.env.MAP_ID) out.push(haritaBul(process.env.MAP_ID) ? `[harita] MAP_ID=${process.env.MAP_ID}: o boydaki her maç bu haritada` : `[harita] MAP_ID=${process.env.MAP_ID} hazır değil, yok sayılıyor`);
  return out;
}

module.exports = { KOK, VARLIK, MEVSIMLER, LISTE, engelYolu, fpKlasoru, dolu, eksikler, havuz, haritaBul, kayitKur, tazele, Torba, rapor };
