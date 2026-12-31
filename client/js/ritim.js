// Birlik ritmi: aynı birliğin askerleri tek beden gibi görünsün diye iki bakışın ortak hesabı (yalnız görüntü; sunucu bilmez).
// Sözleşme docs/ANIMASYON_8_AJAN.md §3. Uzunluk metre (coords.js LX, LY), hız m/sn, açı rad, evre çevrim (0..1), now ms, dt sn.
//
// Bağlarken:
//  - Evre GERİ YAZILIR: r.phase = ritim.evre(r.id, r.phase + adım, dt). Her çağrı yalnız o karenin küçük düzeltmesini ekler
//    (tempo en çok %6 sapar; `sapma` verilirse birlikten kopukken o kadar), bu yüzden evre hiç sıçramaz; geri yazılmazsa birlik uygun adıma girmez.
//  - ekle()'ye ve yon()'a HAM yön verilir (sunucunun fx/fy'sinden), ekranda dönmekte olan yön değil: yoksa kendi çıktısını izler.
//  - Dövüşen, sersemleyen, gardında bekleyen, kahraman: adim = 'mesgul' (dört addan başka her şey). Topluluğu bağlar, ortak yöne karışmaz.
//  - bekle() bir evre kaymasıdır: (now / 1000 / klip.dur + bekle(id)) % 1. Kişisel tempo katılırsa birlik yeniden dağılır.
//  - Her karede çağıran ekle() yerine kayit(r) verir: alanlar kayıttan okunur, bitir() çıktıyı kayda yazar (r.yonF, r.evreD, r.bekle, r.dalga).
//    Kesirli değiştirge ve dönüş bellek ayırır; kayitta hiçbiri yoktur. Evre yine geri yazılır: r.phase += r.evreD * dt.
//  - ritimKur({ sapma: 0.2, tempoPay: 0.24 }): kuşbakışı. Birlik 6-7 yerine 2,5 sn'de adım tutar; göz modunda ayak kaymasını artırdığı için orada kullanılmaz.
//  - ritimKur({ yonPay: 0 }): kişisel yön payı yok (sekiz yönlü resimde sınırdaki birlik ikiye bölünmesin).
const HUCRE = 2.5;            // m: komşu hücrelerdeki aynı birlik tek topluluktur (diziliş aralığı 1,1-1,5 m)
const SAPMA = 0.06;           // adım düzeltmesinin tempoya oranı, adım tutmuşken en çok
const EVRE_PAY = 0.03;        // çevrim, ±: kişisel adım payı
const YON_PAY = 0.055;        // rad, ±: kişisel yön payı (3°)
const DONUS = 1.8;            // rad/sn: duran askerin en hızlı dönüşü
const TAM = Math.cos(1.05), HIC = Math.cos(1.57);     // ortak yönden 60°'ye kadar uyar, 90°'den ötesi kendi işine bakıyordur
const UNUT = 1500;            // ms: bu kadar görülmeyen kimlik silinir
const ADIM = { walk: 1, trot: 2, run: 3 };
const PI = Math.PI, TUR = PI * 2;

const karma = (n) => { n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d); n = Math.imul(n ^ (n >>> 12), 0x297a2d39); return ((n ^ (n >>> 15)) >>> 0) / 4294967296; };
const tekil = (id) => (Math.imul(id | 0, 2654435761) >>> 0) / 4294967296;

export function ritimKur({ yonPay = YON_PAY, sapma = SAPMA, tempoPay = 0.12 } = {}) {
  const yer = new Map(), sahipler = new Map(), turler = new Map();      // kimlik → sıra; sahip ve tür → küçük sayı
  const sahipKarma = [], sahipAd = [], kyt = [];                          // kyt: çıktının yazılacağı kayıt (ekle ile gelende null)
  const gel = new Float64Array(6);                                       // gelen asker: x, y, hız x, hız y, yön, evre
  let kap = 0, son = 0, bosN = 0, aktifN = 0, kare = 0, simdi = 0, dt = 0;
  // Asker başına (sıra ile)
  let kimlik, gorul, bos, aktif, sah, tk, tu, ad, px, py, vx, vy, ham, onceHam, sap, ev, tempo, cor, bk, dl, yeni, hu, al, p1, p2, pt, pg;       // p1, p2, pt: kimlikten gelen paylar; pg: birliğinki
  // Hücre ve topluluk başına (topluluk = kök hücre)
  let hs, hk, hx, hy, kok, gn, gx, gy, gr, gyx, gyy, gox, goy, gyn, gvx, gvy;
  // Adım kümesi: topluluk + adım + tür
  let ak, aad, atu, an, at, avx, avy, asx, asy, asn, aref, baz;
  let tab, tabK, tab2, tab2K, maske = 0, hN = 0, aN = 0;

  const F = (n, eski) => { const a = new Float64Array(n); if (eski) a.set(eski); return a; };
  const I = (n, eski) => { const a = new Int32Array(n); if (eski) a.set(eski); return a; };
  function buyut() {
    const n = kap ? kap * 2 : 128;
    kimlik = I(n, kimlik); gorul = F(n, gorul); bos = I(n, bos); aktif = I(n, aktif); sah = I(n, sah); tk = I(n, tk); tu = I(n, tu); ad = I(n, ad);
    px = F(n, px); py = F(n, py); vx = F(n, vx); vy = F(n, vy); ham = F(n, ham); onceHam = F(n, onceHam); sap = F(n, sap);
    ev = F(n, ev); tempo = F(n, tempo); cor = F(n, cor); bk = F(n, bk); dl = F(n, dl); yeni = I(n, yeni); hu = I(n, hu); al = I(n, al);
    p1 = F(n, p1); p2 = F(n, p2); pt = F(n, pt); pg = F(n, pg);
    hs = I(n); hk = I(n); hx = I(n); hy = I(n); kok = I(n); gn = I(n); gyn = I(n);
    gx = F(n); gy = F(n); gr = F(n); gyx = F(n); gyy = F(n); gox = F(n); goy = F(n); gvx = F(n); gvy = F(n);
    ak = I(n); aad = I(n); atu = I(n); an = I(n); asn = I(n); aref = I(n); baz = I(n * 4);
    at = F(n); avx = F(n); avy = F(n); asx = F(n); asy = F(n);
    tab = I(n * 4); tabK = I(n * 4); tab2 = I(n * 4); tab2K = I(n * 4); maske = n * 4 - 1;
    kap = n;
  }
  buyut();

  const no = (m, ad2) => { let k = m.get(ad2); if (k === undefined) m.set(ad2, k = m.size); return k; };
  function sahipNo(s) {
    let k = sahipler.get(s);
    if (k === undefined) {
      const t = String(s); let h = 2166136261;
      for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
      sahipler.set(s, k = sahipler.size); sahipKarma.push(h | 0); sahipAd.push(s);
    }
    return k;
  }
  const ara = (s, k, x, y) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(s * 8 + k + 1, 83492791)) & maske;
  function hucre(s, k, x, y, ekle) {
    let p = ara(s, k, x, y);
    while (tabK[p] === kare) {
      const c = tab[p];
      if (hx[c] === x && hy[c] === y && hs[c] === s && hk[c] === k) return c;
      p = (p + 1) & maske;
    }
    if (!ekle) return -1;
    const c = hN++;
    tabK[p] = kare; tab[p] = c; hs[c] = s; hk[c] = k; hx[c] = x; hy[c] = y; kok[c] = c;
    gn[c] = gyn[c] = 0; gx[c] = gy[c] = gr[c] = gyx[c] = gyy[c] = gox[c] = goy[c] = gvx[c] = gvy[c] = 0;
    baz[c * 4 + 1] = baz[c * 4 + 2] = baz[c * 4 + 3] = -1;
    return c;
  }
  function bul(c) { while (kok[c] !== c) { kok[c] = kok[kok[c]]; c = kok[c]; } return c; }
  function bagla(c, x, y) {
    const o = hucre(hs[c], hk[c], x, y, false);
    if (o < 0) return;
    const a = bul(c), b = bul(o);
    if (a !== b) kok[b] = a;
  }
  function adimKumesi(g, a, t) {
    let p = ara(g, a, t, 7);
    while (tab2K[p] === kare) {
      const q = tab2[p];
      if (ak[q] === g && aad[q] === a && atu[q] === t) return q;
      p = (p + 1) & maske;
    }
    const q = aN++;
    tab2K[p] = kare; tab2[p] = q; ak[q] = g; aad[q] = a; atu[q] = t; an[q] = asn[q] = 0; aref[q] = q;
    at[q] = avx[q] = avy[q] = asx[q] = asy[q] = 0;
    return q;
  }
  /** Adım kümesinin ortalamasıyla aynı hızda ve aynı yöne mi gidiyor */
  function uyar(i, q) {
    const t = at[q] / an[q], x = avx[q], y = avy[q];
    if (!(tempo[i] > 0.2) || Math.abs(tempo[i] - t) > t * tempoPay) return false;
    return vx[i] * x + vy[i] * y > 0.8 * Math.sqrt((vx[i] * vx[i] + vy[i] * vy[i]) * (x * x + y * y));
  }

  /** gel'deki asker bu kareye girer */
  function isle(id, sahip, sq, tur, adim, r) {
    const yon = gel[4], evre = gel[5];
    let i = yer.get(id);
    if (i === undefined) {
      if (!bosN && son === kap) buyut();
      i = bosN ? bos[--bosN] : son++;
      yer.set(id, i); kimlik[i] = id; yeni[i] = 1;
      sap[i] = tempo[i] = cor[i] = 0; ham[i] = yon; ev[i] = evre; al[i] = ad[i] = -1;
      p1[i] = karma(id); p2[i] = karma(id + 7919); pt[i] = tekil(id); sah[i] = -1;
    } else if (al[i] === kare) return;                                    // aynı karede iki kez
    else if (simdi - gorul[i] > 500) { sap[i] = 0; ham[i] = yon; }        // görünmezken döndü
    aktif[aktifN++] = i; al[i] = kare; gorul[i] = simdi;
    const s = sahipNo(sahip);
    if (sah[i] !== s || tk[i] !== (sq | 0)) { sah[i] = s; tk[i] = sq | 0; pg[i] = karma(sahipKarma[s] + tk[i] * 31); }
    tu[i] = no(turler, tur); kyt[i] = r;
    px[i] = gel[0]; py[i] = gel[1]; vx[i] = gel[2]; vy[i] = gel[3]; onceHam[i] = ham[i]; ham[i] = yon;
    const a = sahip === 'wild' ? -1 : adim === '' ? 0 : ADIM[adim] || -1;      // kurt sürüsü uygun adım yürümez, tek yöne bakmaz
    if (a > 0 && ad[i] === a && !yeni[i]) {
      if (dt > 0 && dt < 0.25) {
        const d = evre - ev[i], h = (d - Math.round(d)) / dt - cor[i];                   // askerin kendi temposu (düzeltme katılmadan)
        if (h < 6 && h > -6) tempo[i] = tempo[i] ? tempo[i] + (h - tempo[i]) * (1 - Math.exp(-6 * dt)) : h;
      }
    } else if (a !== ad[i]) { tempo[i] = 0; cor[i] = 0; }
    ad[i] = a; ev[i] = evre;
  }

  return {
    basla(now) {
      const g = kare ? now - simdi : 0;
      dt = g > 0 ? Math.min(0.25, g / 1000) : 0;
      simdi = now; kare = (kare + 1) & 0x3fffffff || 1; aktifN = 0;
    },
    ekle(id, sahip, sq, tur, x, y, hizX, hizY, yon, adim, evre) {
      gel[0] = x; gel[1] = y; gel[2] = hizX; gel[3] = hizY; gel[4] = yon; gel[5] = evre;
      isle(id, sahip, sq, tur, adim, null);
    },
    /** Aynısı, kaydın kendisinden: id, owner, sq, kind, x, z, vx, vz, sYaw, phase, ritimAd (adım adı). Bellek ayırmaz */
    kayit(r) {
      gel[0] = r.x; gel[1] = r.z; gel[2] = r.vx; gel[3] = r.vz; gel[4] = r.sYaw; gel[5] = r.phase - Math.floor(r.phase);
      isle(r.id, r.owner, r.sq, r.kind, r.ritimAd, r);
    },
    bitir() {
      hN = aN = 0;
      // 1) Topluluklar: dolu hücreler, komşularıyla birleşir
      for (let n = 0; n < aktifN; n++) {
        const i = aktif[n];
        hu[i] = hucre(sah[i], tk[i], Math.floor(px[i] / HUCRE), Math.floor(py[i] / HUCRE), true);
      }
      for (let c = 0; c < hN; c++) { const x = hx[c], y = hy[c]; bagla(c, x + 1, y); bagla(c, x, y + 1); bagla(c, x + 1, y + 1); bagla(c, x - 1, y + 1); }
      for (let n = 0; n < aktifN; n++) {
        const i = aktif[n], g = hu[i] = bul(hu[i]);
        gn[g]++; gx[g] += px[i]; gy[g] += py[i];
        if (ad[i] === 0) { gyn[g]++; gyx[g] += Math.cos(ham[i]); gyy[g] += Math.sin(ham[i]); }
        else if (ad[i] > 0) {
          const q = al[i] = adimKumesi(g, ad[i], tu[i]);
          if (tempo[i] > 0.2) { an[q]++; at[q] += tempo[i]; avx[q] += vx[i]; avy[q] += vy[i]; }
        }
      }
      // 2) Ortalamadan çok ayrı duranlar (başka işi olan) ortak yönü çekmez; ortak evre yalnız uyanlardan
      for (let n = 0; n < aktifN; n++) {
        const i = aktif[n], g = hu[i], x = px[i] - gx[g] / gn[g], y = py[i] - gy[g] / gn[g], r = x * x + y * y;
        if (r > gr[g]) gr[g] = r;
        if (ad[i] === 0) {
          const c = Math.cos(ham[i]), s = Math.sin(ham[i]);
          if (c * gyx[g] + s * gyy[g] > 0.2 * Math.sqrt(gyx[g] * gyx[g] + gyy[g] * gyy[g])) { gox[g] += c; goy[g] += s; }
        } else if (ad[i] > 0 && an[al[i]] && uyar(i, al[i])) {
          const q = al[i], f = ev[i] * TUR;
          asn[q]++; asx[q] += Math.cos(f); asy[q] += Math.sin(f);
        }
      }
      // Farklı türler aynı tempodaysa kalabalık olanın adımına uyar
      for (let q = 0; q < aN; q++) { const b = ak[q] * 4 + aad[q]; if (asn[q] && (baz[b] < 0 || asn[q] > asn[baz[b]])) baz[b] = q; }
      for (let q = 0; q < aN; q++) {
        const b = baz[ak[q] * 4 + aad[q]];
        if (b >= 0 && b !== q && asn[q] && Math.abs(at[q] / an[q] - at[b] / an[b]) < at[b] / an[b] * 0.05) aref[q] = b;
      }
      // 3) Asker başına çıktı: hepsi kendi eski değerinden yumuşakça gider, topluluk değişince atlamaz
      const sonum = Math.exp(-10 * dt), don = 1 - Math.exp(-4 * dt);
      for (let n = 0; n < aktifN; n++) {
        const i = aktif[n], g = hu[i], k1 = p1[i], k2 = p2[i];
        // Adım
        cor[i] = 0;
        if (ad[i] > 0) {
          const q = al[i], b = aref[q];
          if (asn[b] + (b === q ? 0 : asn[q]) > 1 && uyar(i, q)) {
            const e = Math.atan2(asy[b], asx[b]) / TUR + (k1 * 2 - 1) * EVRE_PAY - ev[i], f = e - Math.round(e), m = (SAPMA + (sapma - SAPMA) * Math.min(1, Math.max(0, Math.abs(f) - 0.05) / 0.15)) * tempo[i];
            cor[i] = Math.max(-m, Math.min(m, f * (sapma > SAPMA ? 2.5 : 1.5)));
          }
        }
        // Yön
        if (ad[i] === 0) {
          const o = onceHam[i] + sap[i], L = Math.sqrt(gox[g] * gox[g] + goy[g] * goy[g]);
          let hedef = ham[i];
          if (gyn[g] > 1 && L > 0.35 * gyn[g]) {
            const c = (Math.cos(ham[i]) * gox[g] + Math.sin(ham[i]) * goy[g]) / L, w = c >= TAM ? 1 : c <= HIC ? 0 : (c - HIC) / (TAM - HIC);
            const a = Math.atan2(goy[g], gox[g]) + (k2 * 2 - 1) * yonPay - ham[i];
            if (w > 0) hedef += w * (a - TUR * Math.round(a / TUR));
          }
          const f = hedef - o, m = DONUS * dt, y = o + Math.max(-m, Math.min(m, (f - TUR * Math.round(f / TUR)) * don)) - ham[i];
          sap[i] = y - TUR * Math.round(y / TUR);                             // açı sarma burada elle: işlev dönüşü bellek ayırır
        } else if (sap[i]) { sap[i] *= sonum; if (sap[i] < 1e-3 && sap[i] > -1e-3) sap[i] = 0; }
        // Dalga ortadan dışa yayılır; bekleyiş evresi birliğe özgü, dalga ve kişisel payla kayık
        const tek = gn[g] < 2 || sahipAd[sah[i]] === 'wild', r = Math.sqrt(gr[g]);
        const x = px[i] - gx[g] / gn[g], y = py[i] - gy[g] / gn[g];
        const D = tek ? pt[i] : Math.max(0, Math.min(1, (r > 0.01 ? Math.sqrt(x * x + y * y) / r : 0) * 0.92 + 0.08 * k1));
        const B = tek ? pt[i] : 0.76 * pg[i] + 0.16 * D + 0.07 * k2;
        if (yeni[i]) { dl[i] = D; bk[i] = B; yeni[i] = 0; } else {
          const md = 0.8 * dt, mb = 0.06 * dt;
          dl[i] += Math.max(-md, Math.min(md, D - dl[i])); bk[i] += Math.max(-mb, Math.min(mb, B - bk[i]));
        }
        al[i] = kare;
        const k = kyt[i];
        if (k !== null) { k.yonF = sap[i]; k.evreD = cor[i]; k.bekle = bk[i]; k.dalga = dl[i]; }
      }
      // 4) Ölen ve kaybolanlar
      if ((kare & 31) === 0) {
        for (let i = 0; i < son; i++) {
          if (kimlik[i] && simdi - gorul[i] > UNUT) { yer.delete(kimlik[i]); kimlik[i] = 0; kyt[i] = null; bos[bosN++] = i; }
        }
      }
    },
    /** Adım evresi; dönen değer geri yazılır (başa bak) */
    evre(id, evre, sn) { const i = yer.get(id); return i === undefined ? evre : evre + cor[i] * sn; },
    /** Görünen yön; duran askerde birliğin ortak yönü */
    yon(id, yon) { const i = yer.get(id); return i === undefined ? yon : yon + sap[i]; },
    bekle(id) { const i = yer.get(id); return i === undefined || yeni[i] ? tekil(id) : bk[i]; },
    dalga(id) { const i = yer.get(id); return i === undefined || yeni[i] ? tekil(id) : dl[i]; },
    /** Bellekteki asker sayısı (test) */
    get sayi() { return yer.size; },
  };
}
