// Kuşbakışında yetenek etkisindeki askerler. Etki sürdüğü sürece görünür, bitince belirgin biçimde kapanır:
//   • Kalkan Duvarı (u.wall): ön hattaki her asker önüne, tehdidin geldiği yöne büyük bir kalkan diker; önünde dost duranlar ve kalkanı bir dostu örtecek olanlar onu
//     arkalarına kaldırır (_saf). Böylece hat duvar gibi okunur, kimsenin yüzü kapanmaz. Dalga içten dışa yayılır; yanaşık kalkanlar kenar kenara gelir. Kalan süre
//     kalkanın kızgın oluğundan okunur: ısı tepeden dibe iner. Ok saplanır ya da seker, vuruşta kalkan sarsılır.
//     Yürüyen asker kalkanını yerden kaldırıp taşır, durunca yeniden diker. Bitişte kalkanlar dıştan içe sökülüp askerin sırtına toplanır.
//   • Aslan Narası (u.cry): bastığı yerde kor dolu pençe izi, omzunda kor soluğu · Hücum Borusu (u.ral): sırtta dalgalanan flama · Sancak: yükselen sıcak ışık.
// combat.js → kit kurar; sil() kare başında, ciz(dt) kare sonunda çağrılır; olay(ev) her savaş olayında (true: başkası işlemesin). Karede ve olayda bellek ayırmaz.
//
// Çizim: yer (gölge, ezik toprak; birim gölgelerinin üstü) + on (kalkanlar). Kalkan, arkasındaki askeri örter ama önündeki askerin, yapının ve ağacın ARKASINDA kalır:
// kalkanlar birimlerin ve yapıların derinliğine göre en az sayıda dilime ayrılır (_dilimle). Safta iki dilim yeter (arkaya kaldırılanlar, ön hat); iç içe kalabalıkta en
// çok DILIM. Dilimler aynı diziyi paylaşır. Dilim yetmezse kalkan bir askerin arkasında kalabilir, ama hiçbir zaman önündeki yapının üstüne çıkmaz.
import { store, IS_MOBILE } from '../store.js';
import { ETKI } from '../etki.js';
import { SlotPool, FX } from '../worldfx.js';
import { TH2 } from '../iso.js';
import { WORLD_SCALE } from './base.js';
import { KAB, MX, MY, GOLGE_X, GOLGE_Y, Q, KabGfx, kabSayfa, kabIsik } from './kabartma.js';

const TAU = Math.PI * 2, BEYAZ = 0xffffff, SICAK = 0xffb765;
const calm = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
// ---- ayar
const AC = [0, 9, 18, 27, 36, 45, 135, 150, 165, 180].map((d) => d * Math.PI / 180), ON = 6;      // art/fx/kab_koruma.py → AC; ilk ON kare ön yüz
const EN = 1.12, YUK = 1.60;            // kalkanın pişmiş eni, boyu (m)
const BOY = 0.84, BOY_ARMA = 0.92;      // oyundaki ölçek: askerin göğsüne gelir, başı ve omzu açık kalır
const ARD_BOY = 0.90, ARD_KAL = 0.34;   // arkaya kaldırılan kalkan: ölçek çarpanı, yerden yüksekliği (m). Miğferin iki yanından ve üstünden okunur
const DALGA = 0.20;                     // duvarın içten dışa yayılması (sn)
const KALDIR = 0.085, VUR = 0.15;       // kalkan havaya kalkar, yere vurur (sn)
const CEV = 0.13, CEV_ARA = 0.85;        // yüz değişimi: kalkan kenarına döner, dar anda yüz değişir, açılır (sn); sonraki değişime en az bu kadar var
const CEV_ARD = 2.30, CEV_ON = 1.60;    // ön yüzden arkaya, arkadan öne geçiş (güneyden sapma, radyan): arası geniş, sınırda gidip gelmez
const SOK = 0.30;                       // sökülüp toplanması (sn)
const OK_EN_COK = 4, OKB = 5;           // kalkanda kalan ok; alanları: u, v, cins, yaş, tüyünün rengi
const FL_ARA = 1.75, FL_SEYREK = 1.2, FL_KAT = 0.40;    // boru flaması: kalabalıkta iki flama arası (m), seyrek dizilişte; ikinci kademenin yüksekliği (m)
const MAKS_BIRIM = 512, MAKS_PARCA = 160, MAKS_YAPI = 256, DILIM = 6, DILIM_ASKER = 3, DILIM_COK = 3;      // yalnız asker sırası için en çok DILIM_ASKER; gerisi komutana ve araya yapı ya da ağaç girince. DILIM_COK'tan çoğu birleştirilmeye çalışılır (_birlestir)
const KALKAN = 8, SOLUK = 9, SIFA = 10, FLAMA = 11;           // kendi gölgelendirici biçimlerimiz

// Karede bellek ayrılmasın: işlevlere ondalık sayı doğrudan verilmez, buradan geçer (kabartma.js → Q). A: _parca, B: _yy ve _yapiArasi. RT: hazır rastgele sayılar
const A = new Float64Array(9), B = new Float64Array(6), RT = Float32Array.from({ length: 256 }, (_, i) => { const v = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return v - Math.floor(v); });

const cl = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const rnd = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
const yuv = Math.round, sar = (a) => a - TAU * yuv(a / TAU);           // kısa kalmalı: derleyici çağıranın içine katar, bellek ayrılmaz
const yumusak = (p) => p * p * (3 - 2 * p);
const tuy = (c) => ((c >> 17 & 0x7f) + 0x5e) << 16 | ((c >> 9 & 0x7f) + 0x56) << 8 | ((c >> 1 & 0x7f) + 0x4a);      // ok tüyü: kirli beyaza çalan krallık rengi
const derinlik = (y) => 1000 + y / TH2 * 10 + 3, UST = 1e8;   // birimlerin derinlik ölçüsü (scene.js); UST: önünde kimse yok

export const EK = { ad: 'Koruma', glsl: `if (bicim < 8.5) {      // kalkan. ek.x kalan süre, ek.z yükseklik (0 dip, 1 tepe); p: 0,5 rakip + 0,25 arka yüz, q: vuruş parlaması
    vec4 t = doku(vUv), n = nrm(vUv); vec3 r = t.rgb / max(t.a, 0.004);
    float foe = step(0.45, vAyar.z), arka = step(0.2, vAyar.z - 0.5 * foe), gece = clamp((uGun.y - 0.55) * 5.0, 0.0, 1.0), uzak = clamp((vYer.z - 1.7) * 0.5, 0.0, 1.0);
    float mx = max(r.r, max(r.g, r.b)), doy = (mx - min(r.r, min(r.g, r.b))) / max(mx, 0.02), metal = clamp(n.w, 0.0, 1.0), sic = clamp(n.w - 1.0, 0.0, 1.0);
    float maden = max(clamp(doy * 1.6, 0.0, 1.0), metal), derz = 4.0 * maden * (1.0 - maden) * (1.0 - doy * 0.5);       // boya ile maden arasındaki ara piksel ikisinin karışımıdır, sınır ince bir gölge derzi olur
    vec3 b = mix(vRenk.rgb * (1.12 + 0.12 * uzak), vec3(1.0), maden);
    float y = (vEk.z - 0.18) / 0.62, sv = vEk.x, dolu = (1.0 - smoothstep(sv - 0.07, sv + 0.03, y)) * step(0.004, sv);
    vec3 s = isikla(r * b, n.xyz, metal * (1.0 - 0.35 * sic)) + r * b * (0.05 + 0.40 * max(0.0, n.y)) * (1.0 - 0.80 * metal) * (1.0 - arka * maden) * (1.0 + arka * (0.25 + 0.35 * uzak)) * uOrtam.rgb;       // bize bakan yüz gölgede kalmasın: krallık rengi okunur (arkada yalnız boyalı deri açılır, tahta koyu kalır)
    s *= (1.0 - 0.42 * derz * (1.0 - uzak)) * mix(0.62, 1.06, smoothstep(0.12, 0.92, vEk.z)) * (1.0 + 0.85 * gece);            // dibe doğru kendi gölgesi; gece örtüsü üstüne bindiğinden kalkan ay ışığını yener
    s *= mix(1.0, mix(0.55, 1.0, dolu), sic * (1.0 - 0.4 * foe));
    float d = gurultu(vYer.xy * 0.13 + vec2(0.0, zaman * 1.3)), kenar = exp(-pow(abs(y - sv) * 11.0, 2.0)) * step(0.02, sv) * step(sv, 0.985), oluk = sic * sic;
    vec3 kor = mix(mix(vec3(1.0, 0.27, 0.03), vec3(1.0, 0.50, 0.12), d), mix(vec3(0.95, 0.10, 0.02), vec3(1.0, 0.36, 0.10), d), foe);
    float hale = max(0.0, texture2D(uMainSampler[1], vUv, 2.6).b * 2.0 - 1.06);
    s += kor * (oluk * dolu * (0.85 + 0.35 * d) + (oluk + sic * 0.5) * kenar * 0.7 + (sic * (0.30 + 0.75 * uzak + 1.5 * gece) + hale * (0.55 + 0.50 * gece + 0.60 * arka * uzak)) * dolu) * isi * (1.0 + 0.25 * gece);
    float bant = pow(max(0.0, sin(vYer.x * 0.0062 + vYer.y * 0.0044 - zaman * 1.4)), 160.0);       // duvarın üstünden geçen güneş parıltısı
    s += (metal * 0.30 + 0.02) * bant * uGun.x * vec3(1.0, 0.96, 0.86) * uOrtam.rgb;
    s += vec3(1.0, 0.72, 0.40) * vAyar.w * (0.55 * oluk + 0.30 * sic + 0.42 * metal * max(0.0, n.y) * max(0.0, 1.0 - doy * 1.8) + 0.03);        // vuruş: oluk ve çelik göbek parlar, krallık rengi ve arma okunur kalır
    c = vec4(min(s, vec3(1.0)) * t.a, t.a) * a;
  } else if (bicim < 9.5) {              // kor yelesi: askerin ARKASINDA yanar, gövdesi önünü örter; omuzdan ve miğferden dil dil taşar. p: tohum
    vec2 p = vUv; float h = clamp(0.5 - 0.5 * p.y, 0.0, 1.0), to = vAyar.z * 61.0;
    vec2 q = vec2(p.x * 2.1 + (gurultu(vec2(p.x * 1.7 + to, h * 1.6 - zaman * 1.2)) - 0.5) * 1.5, h * 1.25 - zaman * 1.7), z = vec2(q.x * 0.82 - q.y * 0.57, q.x * 0.57 + q.y * 0.82);      // dönük örgü: gürültünün kareleri görünmesin
    float n = gurultu(q * 1.5 + to) * 0.42 + gurultu(z * 3.1 - to) * 0.34 + gurultu(q * 6.7 + to * 2.0) * 0.24;
    float en = 0.66 + 0.40 * sin(min(h * 3.4, 1.571));             // gövdeden çıkar: dipte dar, omuz hizasında geniş
    float g = (0.22 + n * 1.25) * max(0.0, 1.0 - pow(abs(p.x) / en, 2.2)) * smoothstep(0.0, 0.26, h) - mix(0.18, 1.02, pow(h, 0.85)), f = smoothstep(0.0, 0.20, g);
    vec3 r = mix(vec3(0.60, 0.06, 0.01), vec3(1.0, 0.34, 0.05), smoothstep(0.02, 0.22, g)); r = mix(r, vec3(1.0, 0.74, 0.32), smoothstep(0.20, 0.52, g));
    c = vec4(r * f, f * 0.60) * a;
  } else if (bicim < 10.5) {             // şifa: askerin arkasında yerden yükselen, usulca kıvrılan altın ışık
    vec2 p = vUv; float h = clamp(0.5 - 0.5 * p.y, 0.0, 1.0), to = vAyar.z * 61.0;
    float n = gurultu(vec2(p.x * 2.6 + to, h * 1.5 - zaman * 0.55)) * 0.6 + gurultu(vec2(p.x * 6.5 - to, h * 3.2 - zaman * 1.0)) * 0.4;
    float f = pow(max(0.0, 1.0 - p.x * p.x * 1.15), 1.6) * smoothstep(0.0, 0.14, h) * pow(max(0.0, 1.0 - h), 1.15) * (0.30 + 1.35 * smoothstep(0.34, 0.78, n));
    c = vec4(vRenk.rgb * min(f, 1.0), min(f, 1.0) * uGun.w) * a;
  } else if (bicim < 11.5) {             // boru flaması: krallık rengi, çevresinde kenar ışığı; gece örtüsünü yener. p: komutan
    vec4 t = doku(vUv), n = nrm(vUv); vec3 r = t.rgb / max(t.a, 0.004);
    float mx = max(r.r, max(r.g, r.b)), gece = clamp((uGun.y - 0.55) * 5.0, 0.0, 1.0);
    vec3 b = mix(vRenk.rgb, vec3(1.0), smoothstep(0.10, 0.26, (mx - min(r.r, min(r.g, r.b))) / max(mx, 0.02)));
    vec3 s = isikla(r * b, n.xyz, clamp(n.w, 0.0, 1.0)) * (1.0 + 0.9 * gece) + r * b * 0.35 * gece;
    float kenar = 1.0 - smoothstep(0.42, 0.90, texture2D(uMainSampler[0], vUv, 2.3 - clamp((vYer.z - 1.6) * 0.9, 0.0, 1.2)).a);      // uzakta kenar incelir, renk okunur kalır
    s += vec3(1.0, 0.76, 0.44) * kenar * (0.10 + 0.22 * vAyar.z + 0.62 * gece);
    c = vec4(min(s, vec3(1.0)) * t.a, t.a) * a;
  }` };

/** Kalkan katmanının bir dilimi: ana katmanın dizisinden [bas, son) köşelerini kendi derinliğinde çizer */
class Dilim extends Phaser.GameObjects.Graphics {
  constructor(scene, ana) { super(scene); this.ana = ana; this.bas = this.son = 0; this.setDepth(1000).setVisible(false); scene.add.existing(this); }

  renderCanvas() {}

  renderWebGL(renderer, src, camera, parentMatrix) {
    const A = src.ana, D = A.sayfa, end = src.son * 8;
    if (src.son <= src.bas || !A.V || !D.hazir) return;
    const pipe = renderer.pipelines.set(A.hat, src);
    if (pipe.vertexCount) pipe.flush();
    const o = A.ortam, G = A.gun, m = Phaser.GameObjects.GetCalcMatrix(src, camera, parentMatrix).calc.matrix, a = m[0], d = m[3], e = m[4], f = m[5], V = A.V, T = A.T;
    pipe.set4f('uOrtam', o[0], o[1], o[2], o[3]); pipe.set4f('uGun', G[0], G[1], G[2], G[3]); pipe.set3f('uKam', e, f, 1 / a);
    for (let i = src.bas * 8; i < end;) {
      if (pipe.vertexCapacity - pipe.vertexCount < 6) pipe.flush();
      pipe.setTexture2D(D.tex[0]); pipe.setTexture2D(D.tex[1]);
      const room = pipe.vertexCapacity - pipe.vertexCount, stop = Math.min(end, i + (room - room % 6) * 8), F = pipe.vertexViewF32, U = pipe.vertexViewU32;
      let q = pipe.vertexCount * 8;
      for (; i < stop; i += 8, q += 8) {
        F[q] = V[i] * a + e; F[q + 1] = V[i + 1] * d + f; F[q + 2] = V[i + 2]; F[q + 3] = V[i + 3];
        U[q + 4] = T[i + 4]; U[q + 5] = T[i + 5]; U[q + 6] = T[i + 6]; U[q + 7] = T[i + 7];
      }
      pipe.vertexCount = q / 8;
      pipe.currentBatch.count = pipe.vertexCount - pipe.currentBatch.start;
    }
  }
}

/** Etki altındaki bir asker. k: 0 kalkan yok, 1 dikili, 2 sökülüyor · t: dikilişten beri (sn; eksi: sırasını bekliyor) */
const yuva = () => ({
  u: null, no: 0, gor: 0, x: 0.5, y: 0.5, h: 84, boy: 1.5, pay: 0.5, bey: false, ekip: null, foe: false,
  k: 0, t: 0.5, cik: 0.5, q: 0.5, kalan: 0.5, sure: 5.5, ob: null, seri: 0, vurdu: false,
  yon: 0.5, hyon: 0.5, tyon: 0.5, hed: null, arka: false, cev: 0, yuz: 0.5, cevT: 0.5, hx: 0.5, hy: 0.5, hb: 1.5, kx: 0.5, ky: 0.5, kb: 1.5,      // yön ve hedefi, süzülmüş tehdit yönü ve o düşman; yüz: 0 ön … 1 arka, cev: dönüyor; komşuya hizalanma (m), en çarpanı
  on: false, onde: false, bek: 0.5, ard: 0.5, ort: 0.5, sik: 0.5,                                  // önünde dost var; kalkan arkaya kaldırılacak mı, kaç yoklamadır, ne kadar kalktı 0..1; önde dursa örteceği dost payı
  tasi: 0.5, geri: 0.5, vgeri: 0.5, sal: 0.5, vsal: 0.5, parla: 0.5, vur: 0.5, isi: 1.5,                // taşınma 0..1; geri itilme ve yana sallanma yayı; vuruş parlaması; ısı
  dus: 12.5, pk: 0.5, okSay: 0, okBas: 0, ok: new Float32Array(OK_EN_COK * OKB), okYon: 0.5, okT: 9.5,               // saplı oklar · son okun geldiği yön
  cry: 0.5, cryT: 0.5, cseri: 0, cx: 0.5, cy: 0.5, ral: 0.5, flX: 1, sifa: 0.5,                           // nara, boru, şifa zarfları (0..1)
  calar: false, tas: false, sec: false, kat: -1, yog: false, fl: 0.5, flB: 0.5, flK: 0.5, yuk: 0.5,                              // flamayı taşıyor mu, bu yoklamada seçildi mi, yükseklik kademesi; flamanın zarfı, boyu, ek yüksekliği · üst üste binen öbür etkiler 0..1
});

export class Koruma {
  constructor(scene) {
    this.scene = scene;
    this.duvar = true;            // kalkan duvarını bu modül çizer, yetenekfx.js'in eski çizimi susar
    const s = this.sayfa = kabSayfa(scene, 'koruma');
    this.yer = new KabGfx(scene, 83, s, EK);               // birim gölgesinin (82) üstünde, seçim halkasının (84) altında
    this.on = new KabGfx(scene, 1000, s, EK); this.on.alloc(4096);
    this.dilim = []; for (let i = 1; i < DILIM; i++) this.dilim.push(new Dilim(scene, this.on));
    const K = IS_MOBILE ? 0.5 : 1;
    this.S = new SlotPool(IS_MOBILE ? 60 : 110, (i) => { const y = yuva(); y.no = i; return y; });
    this.obek = new SlotPool(8, () => ({ id: 0, ekip: null, x: 0.5, y: 0.5, r: 0.5, bit: 0.5, sure: 5.5, yon: 0.5, var: false }));       // bir duvar: ortak tehdit yönü
    this.boru = new SlotPool(8, () => ({ sahip: null, x: 0.5, bit: 0.5 }));                 // çalınan borunun gösterdiği yer: flamalar oraya bakar
    this.vurus = new SlotPool(IS_MOBILE ? 32 : 64, () => ({ s: null, seri: 0, ok: false, agir: false, renk: 0x8a8a8a, t: 0.5, yon: 0.5 }));               // yoldaki ok ve gelen darbe
    this.kiv = new SlotPool(180 * K | 0, () => ({ x: 0.5, y: 0.5, z: 0.5, vx: 0.5, vy: 0.5, vz: 0.5, t: 0.5, dur: 0.5, r: 0.5 }));        // çelik kıvılcımı (m/sn, z yukarı)
    this.kes = new SlotPool(130 * K | 0, () => ({ x: 0.5, y: 0.5, z: 0.5, vx: 0.5, vy: 0.5, vz: 0.5, t: 0.5, dur: 0.5, r: 0.5, f: 0 }));  // toprak keseği
    this.toz = new SlotPool(48 * K | 0, () => ({ x: 0.5, y: 0.5, t: 0.5, dur: 0.5, r: 0.5, a: 0.5, ay: false }));
    this.sek = new SlotPool(12, () => ({ x: 0.5, y: 0.5, z: 0.5, vx: 0.5, vy: 0.5, vz: 0.5, a: 0.5, va: 0.5, t: 0.5 }));                   // seken ok
    this.iz = new SlotPool(IS_MOBILE ? 70 : 150, () => ({ pence: false, no: 0, x: 0.5, y: 0.5, yon: 0.5, r: 0.5, t: 0.5, son: 0.5, sahip: null, seri: 0 }));     // yer izi; son ≥ 0: sönüyor
    this.bek = new Int32Array(64); this.bekN = 0;          // bu pakette kalkanda kalan okların hedefleri; okun kendisi hemen ardından gelir
    // Görünen birimler (derinlik ve tehdit hesabı)
    this.ux = new Float32Array(MAKS_BIRIM); this.uy = new Float32Array(MAKS_BIRIM); this.uh = new Float32Array(MAKS_BIRIM); this.uw = new Float32Array(MAKS_BIRIM); this.ue = new Array(MAKS_BIRIM).fill(null); this.uu = new Array(MAKS_BIRIM).fill(null); this.un = 0;
    // Görünen yapılar ve ağaçlar (saniyede on kez): kutusu ve derinliği. Kalkan önündekinin arkasında kalır
    this.yx0 = new Float32Array(MAKS_YAPI); this.yx1 = new Float32Array(MAKS_YAPI); this.yy0 = new Float32Array(MAKS_YAPI); this.yy1 = new Float32Array(MAKS_YAPI); this.yd = new Float32Array(MAKS_YAPI); this.yn = 0;
    // Çizilecek parçalar: cins (0 kalkan, 1 arma, 2 flama), sahibi, yeri, karesi…
    const f = () => new Float32Array(MAKS_PARCA), b = () => new Uint8Array(MAKS_PARCA), h = () => new Int16Array(MAKS_PARCA);
    this.P = { cins: b(), s: new Array(MAKS_PARCA).fill(null), x: f(), y: f(), kal: f(), boy: f(), kare: b(), ay: b(), a: f(), sy: f(), ge: f(), eg: f(), lo: f(), hi: f(), ylo: f(), yhi: f(), sira: f(), dil: b(), yap: b(), n: 0 };
    this.sHi = h(); this.sY = h(); this.nokta = f();
    this.sx = new Float32Array(8); this.sy = new Float32Array(8); this.srx = new Float32Array(8); this.sry = new Float32Array(8); this.se = new Array(8).fill(null); this.sn = 0;      // dikili sancaklar
    this.kare = 0; this.now = 0; this.yapT = 0; this.yapL = null; this.uz = 1; this.zoom = 1; this.ts = 1; this.say = 0; this.kom = 0; this.kart = 1; this.dilSay = 0; this.dt = 0.5; this.hiz = 0.5; this.kY = this.kP = this.kA = this.kS = 0.5; this.vx0 = this.vx1 = this.vy0 = this.vy1 = 0.5;
    this.tasiyan = new Array(128).fill(null);
    this._ob = null; this._bakF = (u) => this._bak(u); this._yapiF = (o) => this._yapiAl(o); this._inF = (d) => this._yapiAl(d.img); this._dizF = (u) => this._diz(u);
  }

  sil() { this.yer.clear(); this.on.clear(); for (let i = 0; i < this.dilim.length; i++) this.dilim[i].bas = this.dilim[i].son = 0; }

  /** Süren duvarlar (obek) kalır: komutan gözünden dönünce kalan süre doğru okunur */
  temizle() { for (const p of [this.S, this.vurus, this.kiv, this.kes, this.toz, this.sek, this.iz]) p.clear(); this.bekN = 0; this.sil(); }

  birak() {}                    // katmanları ve dokuyu sahne kendisi yok eder

  _dost(a) { return store.players?.[a]?.teamId ?? a; }

  // ================================================================ olaylar

  /** 'shieldwall' { unitId, ownerId, x, y, r, dur } · 'arrowBlock' { unitId, x, y }, hemen ardından o okun 'proj'u · 'melee' { o, a, x0, y0, x1, y1, hv, v } */
  olay(ev) {
    if (this.scene.cameras.main.zoom < 0.1) return ev.type === 'arrowBlock';
    switch (ev.type) {
      case 'shieldwall': this._kur(ev); return false;
      case 'rally': { const b = this.boru.take(); b.sahip = ev.ownerId; b.x = (ev.tx ?? ev.x + (ev.fx || 0) * 60) * WORLD_SCALE; b.bit = (store.elapsed || 0) + (ev.dur || 8) + 1; return false; }
      case 'arrowBlock': if (this.bekN < 64) this.bek[this.bekN++] = ev.unitId; return true;
      case 'proj': if (this.bekN) this._mermi(ev); return false;
      case 'melee': if (this.say) this._darbe(ev); return false;
    }
    return false;
  }

  /** Kalkanlar içten dışa dikilir. Görünmeyen asker, görüşe girince dikili bulunur */
  _kur(ev) {
    const o = this.obek.take(), S = this.scene;
    o.id = ev.unitId; o.ekip = this._dost(ev.ownerId); o.x = ev.x * WORLD_SCALE; o.y = ev.y * WORLD_SCALE; o.r = ev.r * WORLD_SCALE;
    o.sure = ev.dur || 5; o.bit = (store.elapsed || 0) + o.sure; o.var = false;
    this._birimler(); this._yapilar(); this._obekYon(o);
    this._ob = o; S.unitSprites.forEach(this._dizF); this._saf(true);
    const v = S.cameras.main.worldView;
    if (o.x > v.x && o.x < v.right && o.y > v.y && o.y < v.bottom && !calm?.matches) S.cameras.main.shake(120, 0.0017);
  }

  _diz(u) {
    const o = this._ob, dx = u.curX - o.x, dy = u.curY - o.y, d = Math.sqrt(dx * dx + dy * dy);
    if (d > o.r || !u.spr.visible || this._dost(u.ownerId) !== o.ekip) return;
    const s = this._al(u), yeni = s.k !== 1;
    s.q = Math.min(1, d / o.r); s.ob = o; s.kalan = s.sure = o.sure; s.isi = 1;
    if (yeni) this._dik(s, -s.q * DALGA); else s.isi = 2;
  }

  _dik(s, t) {
    s.k = 1; s.t = t; s.vurdu = t > VUR; s.okSay = s.okBas = 0; s.geri = s.vgeri = s.sal = s.vsal = s.parla = s.vur = s.kx = s.ky = s.tasi = s.ard = s.ort = s.bek = s.sik = s.yuz = s.cevT = 0; s.cev = 0; s.hed = null; s.onde = true; s.kb = 1; s.okT = 9; s.pk = -1;
    s.yon = s.hyon = s.ob ? s.ob.yon : Math.atan2(s.u.fy / MY, s.u.fx / MX);
    this._tehdit(s, true); s.yon = s.hyon; s.arka = Math.abs(sar(s.yon - Math.PI / 2)) > 2.0; s.yuz = s.arka ? 1 : 0;
  }

  /** Askerin yuvası; yoksa açılır */
  _al(u) {
    let s = u.kor;
    if (s && s.live && s.u === u) return s;
    s = this.S.take(); s.u = u; u.kor = s; s.k = 0; s.cry = s.cryT = s.ral = s.sifa = s.fl = s.flK = s.yuk = 0; s.flB = 0.6; s.tas = s.calar = false; s.kat = -1; s.gor = this.kare; s.x = u.curX; s.y = u.curY; s.h = u.h || 84; s.ob = null; s.q = 0; s.cx = 1e9; s.seri++; s.cseri++;
    s.bey = !!u.heroic; s.ekip = this._dost(u.ownerId); s.foe = this.scene._isHostileOwner ? this.scene._isHostileOwner(u.ownerId) : false;
    s.boy = s.bey || u.kind === 'knight' ? BOY * 1.12 : BOY; s.pay = s.bey ? 1.30 : u.kind === 'knight' ? 0.95 : 0.68;
    return s;
  }

  _mermi(ev) {
    for (let i = 0; i < this.bekN; i++) {
      const u = this.scene.unitSprites.get(this.bek[i]);
      if (!u || Math.abs(u.targetX - ev.x1 * WORLD_SCALE) > 30 || Math.abs(u.targetY - ev.y1 * WORLD_SCALE) > 30) continue;
      this.bek[i] = this.bek[--this.bekN];
      const dx = (ev.x0 - ev.x1) * WORLD_SCALE, dy = (ev.y0 - ev.y1) * WORLD_SCALE;
      // Uçuş süresi combat.js → 'proj' ile aynıdır: kıvılcım ok vardığında çıkar
      this._vurusEkle(u, true, false, ev.o === 'wild' ? 0x8a8a8a : this.scene._ownerColorInt(ev.o), Math.min(0.52, Math.max(0.18, Math.sqrt(dx * dx + dy * dy) / (ev.kind === 'rock' ? 950 : 1850))) - 0.02, Math.atan2(dy / MY, dx / MX));
      return;
    }
  }

  /** Yakın vuruş. Vuranın dostları sayılmaz: yanındaki düşmanı kesen askerimiz kendi duvarımızı dövmüş gibi görünmesin. v yalnız ağır vuruşta gelir, yoksa en yakın kalkanlı */
  _darbe(ev) {
    const x = ev.x1 * WORLD_SCALE, y = ev.y1 * WORLD_SCALE, P = this.S, o = ev.o ?? this.scene.unitSprites.get(ev.a)?.ownerId, vuran = o == null ? null : this._dost(o);
    let en = null, enD = 32 * 32;
    for (let i = 0; i < P.cap; i++) {
      const s = P.items[i];
      if (!s.live || s.k !== 1 || s.t < VUR || s.ekip === vuran || (ev.v && s.u.id !== ev.v)) continue;
      const dx = s.u.targetX - x, dy = s.u.targetY - y, d = dx * dx + dy * dy;
      if (d < enD) { enD = d; en = s; }
    }
    if (en) this._vurusEkle(en.u, false, !!ev.hv, 0, 0, Math.atan2((ev.y0 - ev.y1) / MY, (ev.x0 - ev.x1) / MX));
  }

  _vurusEkle(u, ok, agir, renk, t, yon) {
    const s = u.kor;
    if (!s || !s.live || s.u !== u || s.k !== 1) return;
    const v = this.vurus.take(); v.s = s; v.seri = s.seri; v.ok = ok; v.agir = agir; v.renk = renk; v.t = t; v.yon = yon;
    if (ok) { s.okYon = yon; s.okT = 0; }
  }

  /** Kalkan karşıladı: geri itilir, sarsılır, ısınır; çelik kıvılcımı; ok saplanır ya da seker */
  _karsila(v) {
    const s = v.s, g = v.agir ? 1.7 : v.ok ? 0.75 : 1, R = this.now * 71 + s.no * 3.7;
    s.vgeri -= 2.6 * g; s.vsal += (rnd(R, 1) - 0.5) * 7 * g; if (s.vur <= 0) { s.parla = v.ok ? 0.6 : 0.6 + 0.25 * g; s.vur = 0.30; } s.isi = Math.max(s.isi, 1 + 0.12 * g);
    if (!s.u.spr.visible || this.zoom < 0.2) return;
    const c = Math.cos(s.yon), n = Math.sin(s.yon), l = (rnd(R, 2) - 0.5) * 0.7, pay = (s.pk + 0.24) * (1 - s.ard), z = 0.75 + 0.55 * rnd(R, 3) + 0.5 * s.ard, x = s.x + (c * pay - n * l) * MX, y = s.y + (n * pay + c * l) * MY;
    const say = (IS_MOBILE ? 5 : 9) * g | 0;
    for (let i = 0; i < say; i++) {
      const k = this.kiv.take(), a = s.yon + (rnd(R, i + 10) - 0.5) * 2.5, h = 2.2 + 4.2 * rnd(R, i + 30);
      k.x = x; k.y = y; k.z = z; k.vx = Math.cos(a) * h; k.vy = Math.sin(a) * h; k.vz = 0.6 + 3.6 * rnd(R, i + 50); k.t = 0; k.dur = 0.18 + 0.26 * rnd(R, i + 70); k.r = 0.030 + 0.022 * rnd(R, i + 90);
    }
    if (!v.ok) return;
    if (rnd(R, 4) < 0.62) {                                   // saplandı
      const o = s.okBas * OKB, k = rnd(R, 12) < 0.5 ? -1 : 1; s.okBas = (s.okBas + 1) % OK_EN_COK; if (s.okSay < OK_EN_COK) s.okSay++;
      s.ok[o] = k * (0.26 + 0.44 * rnd(R, 13)); s.ok[o + 1] = 0.40 + 0.46 * rnd(R, 5); s.ok[o + 2] = rnd(R, 6) < 0.5 ? 0 : 1; s.ok[o + 3] = 0; s.ok[o + 4] = tuy(v.renk);
    } else {
      const k = this.sek.take(), a = s.yon + (rnd(R, 7) - 0.5) * 1.6; k.x = x; k.y = y; k.z = z + 0.2; k.vx = Math.cos(a) * 3.2; k.vy = Math.sin(a) * 3.2; k.vz = 4.6 + 1.6 * rnd(R, 8); k.a = a; k.va = (rnd(R, 9) < 0.5 ? -1 : 1) * (11 + 8 * rnd(R, 11)); k.t = 0;
    }
  }

  /** Yere vurdu: ezik, kesek, alçak toz */
  _yereVur(s, x, y, yon, r, guc) {
    const m = this.iz.take(), R = this.now * 53 + s.no * 9.1 + x;
    m.pence = false; m.no = rnd(R, 1) < 0.5 ? 0 : 1; m.x = x; m.y = y; m.yon = yon + Math.PI / 2; m.r = r; m.t = 0; m.son = -1; m.sahip = s; m.seri = s.seri;
    if (!s.u.spr.visible || this.zoom < 0.2) return;
    const say = (IS_MOBILE ? 2 : 5) * guc | 0;
    for (let i = 0; i < say; i++) {
      const k = this.kes.take(), a = yon + (rnd(R, i + 10) - 0.5) * 3.4, h = 1.1 + 2.2 * rnd(R, i + 30);
      k.x = x + Math.cos(yon + 1.57) * (rnd(R, i + 60) - 0.5) * 0.7 * r * MX; k.y = y + Math.sin(yon + 1.57) * (rnd(R, i + 60) - 0.5) * 0.5 * r * MY; k.z = 0.05; k.vx = Math.cos(a) * h; k.vy = Math.sin(a) * h; k.vz = 2.0 + 2.6 * rnd(R, i + 50); k.t = 0; k.dur = 0.55 + 0.3 * rnd(R, i + 70); k.r = 0.28 + 0.5 * rnd(R, i + 90); k.f = i & 3;
    }
    const t = this.toz.take(); t.x = x; t.y = y + 9; t.t = 0; t.dur = 0.5; t.r = 0.80 * r * Math.min(1.1, guc); t.a = 0.45; t.ay = rnd(R, 2) < 0.5;
  }

  // ================================================================ kare

  /** Birimler taransın mı: etki altında, yuvası açık ya da etkiye girebilecek kimse yoksa taranmaz */
  _gerek() {
    if (this.boru.count) for (let i = 0; i < this.boru.cap; i++) { const b = this.boru.items[i]; if (b.live && b.bit < store.elapsed) this.boru.drop(b); }
    return this.S.count > 0 || this.scene._etkili > 0 || this.boru.count > 0 || this.sn > 0;
  }

  _birimler() { this.un = 0; this.kare++; this.scene.unitSprites.forEach(this._bakF); }

  /** Her birim: görünenler listeye, etki altındakiler yuvaya */
  _bak(u) {
    const vis = u.spr.visible, i = this.un;
    if (vis && i < MAKS_BIRIM) { this.un++; this.ux[i] = u.curX; this.uy[i] = u.curY; this.uh[i] = u.h || 84; this.uw[i] = u.heroic ? 40 : u.kind === 'knight' ? 34 : 17; this.ue[i] = u.ownerId === 'wild' ? 'wild' : this._dost(u.ownerId); this.uu[i] = u; }
    let s = u.kor;
    if (s && (!s.live || s.u !== u)) s = null;
    if (!s) {
      if (!vis || !(u.wall || u.cry || u.ral || (u.heroic && this.boru.count > 0 && this._caliyor(u.ownerId)) || (this.sn && this._sifada(u)))) return;
      s = this._al(u);
    }
    s.gor = this.kare; s.x = u.curX; s.y = u.curY; s.h = u.h || 84;
  }

  _sifada(u) {
    for (let i = 0; i < this.sn; i++) { const dx = (u.curX - this.sx[i]) / this.srx[i], dy = (u.curY - this.sy[i]) / this.sry[i]; if (dx * dx + dy * dy <= 1 && this.se[i] === this._dost(u.ownerId)) return true; }
    return false;
  }

  /** Komutanın borusu hâlâ sürüyor mu: bayrağını o da kaldırır */
  _caliyor(o) { for (let i = 0; i < this.boru.cap; i++) { const b = this.boru.items[i]; if (b.live && b.sahip === o && b.bit - 1 > store.elapsed) return true; } return false; }

  _sancaklar() {
    this.sn = 0;
    for (const id in store.players) {
      const st = store.players[id].heroes?.commander?.std;
      if (!st || !(st.until > store.elapsed) || this.sn > 7) continue;
      const i = this.sn++; this.sx[i] = st.x * WORLD_SCALE; this.sy[i] = st.y * WORLD_SCALE; this.srx[i] = st.r * MX; this.sry[i] = st.r * MY; this.se[i] = this._dost(id);
    }
  }

  /** Duvarın ortak tehdit yönü: yakındaki düşmanların ağırlıklı ortalaması, yoksa komutanın baktığı yön */
  _obekYon(o) {
    const h = this.scene.unitSprites.get(o.id); if (h) { o.x = h.curX; o.y = h.curY; }
    let X = 0, Y = 0;
    for (let i = 0; i < this.un; i++) {
      if (this.ue[i] === o.ekip) continue;
      const dx = (this.ux[i] - o.x) / MX, dy = (this.uy[i] - o.y) / MY, d = Math.sqrt(dx * dx + dy * dy);
      if (d < 18 && d > 0.05) { const w = 1 / (d * (d + 2)); X += dx * w; Y += dy * w; }
    }
    if (X || Y) o.yon = Math.atan2(Y, X); else if (!o.var) o.yon = h ? Math.atan2(h.fy / MY, h.fx / MX) : Math.PI / 2;
    o.var = true;
  }

  /**
   * Askerin tehdit yönü: dibindeki düşman, üstüne yağan ok, duvarın ortak yönü. Baktığı düşmandan, bir başkası belirgin biçimde yaklaşmadıkça ayrılmaz; küçük
   * kıpırtılar yönü değiştirmez. ilk: yön hemen yerleşir
   */
  _tehdit(s, ilk) {
    let ex = 0, ey = 0, en = 12, eu = null, hx = 0, hy = 0, hd = 99;
    for (let i = 0; i < this.un; i++) {
      if (this.ue[i] === s.ekip) continue;
      const dx = (this.ux[i] - s.x) / MX, dy = (this.uy[i] - s.y) / MY, d = Math.sqrt(dx * dx + dy * dy);
      if (this.uu[i] === s.hed) { hd = d; hx = dx; hy = dy; }
      if (d < en) { en = d; ex = dx; ey = dy; eu = this.uu[i]; }
    }
    s.dus = en;
    if (hd < 12 && en > hd * 0.72 - 0.2) { ex = hx; ey = hy; } else { s.hed = eu; hd = en; }
    const o = s.ob, w = hd < 12 ? 1.6 / (1 + hd * 0.45) / Math.max(0.35, hd) : 0, g = o && o.live ? 0.75 : 0, k = s.okT < 1.6 && en > 2.4 ? 1.1 : 0;      // iç içe girmiş düşmanın yönü belirsizdir: payı azalır
    const X = ex * w + (g ? Math.cos(o.yon) * g : 0) + (k ? Math.cos(s.okYon) * k : 0), Y = ey * w + (g ? Math.sin(o.yon) * g : 0) + (k ? Math.sin(s.okYon) * k : 0);
    if (ilk) s.tyon = s.hyon;
    if (Math.abs(X) + Math.abs(Y) > 0.02) { const f = sar(Math.atan2(Y, X) - s.tyon); if (ilk) s.tyon += f; else if (Math.abs(f) > 0.16) s.tyon = sar(s.tyon + f * 0.34); }
    s.hyon = s.tyon;
  }

  /** Yapılar, surlar, ağaçlar, değirmen: görünenlerin kutusu. Resimlerin kenarı boştur, kutu biraz daralır */
  _yapilar() { this.yn = 0; const S = this.scene, v = S.cameras.main.worldView; this.vx0 = v.x; this.vx1 = v.x + v.width; this.vy0 = v.y; this.vy1 = v.y + v.height; if (S.structObjs) for (let i = 0; i < S.structObjs.length; i++) this._yapiAl(S.structObjs[i]); S._cevre?.forEach(this._yapiF); S.wolfDenSprites?.forEach(this._inF); }

  _yapiAl(o) {
    if (!o || !o.visible || this.yn >= MAKS_YAPI || !(o._depth >= 1000) || o._depth >= 4800) return;
    if (o.x < this.vx0 - 700 || o.x > this.vx1 + 700 || o.y < this.vy0 - 700 || o.y > this.vy1 + 900 || !o.frame) return;
    const w = Math.abs(o._scaleX * o.frame.realWidth), h = Math.abs(o._scaleY * o.frame.realHeight), x = o.x - w * o.originX, y = o.y - h * o.originY;
    if (h < 40 || x > this.vx1 || x + w < this.vx0 || y > this.vy1 + 60 || y + h < this.vy0) return;
    const i = this.yn++; this.yx0[i] = x + w * 0.10; this.yx1[i] = x + w * 0.90; this.yy0[i] = y + h * 0.04; this.yy1[i] = y + h; this.yd[i] = o._depth;
  }

  /** Yanaşık askerlerin kalkanları hizalanır, aralığı kapatacak kadar büyür: duvar */
  _komsular() {
    const P = this.S, L = P.items, W = EN * 0.95 * BOY;
    for (let i = 0; i < P.cap; i++) { const s = L[i]; s.hx = s.hy = 0; s.hb = 1; s.on = false; }
    for (let i = 0; i < P.cap; i++) {
      const a = L[i]; if (!a.live || a.k !== 1) continue;
      for (let j = i + 1; j < P.cap; j++) {
        const b = L[j]; if (!b.live || b.k !== 1 || b.ekip !== a.ekip) continue;
        const dx = (b.x - a.x) / MX, dy = (b.y - a.y) / MY; if (dx * dx + dy * dy > 8) continue;
        if (Math.cos(a.hyon - b.hyon) < 0.5) continue;
        const y = a.hyon + sar(b.hyon - a.hyon) * 0.5, c = Math.cos(y), n = Math.sin(y), yan = -dx * n + dy * c, ileri = dx * c + dy * n, u = Math.abs(yan);
        if (a.bey || b.bey) continue;
        if (u < 0.80 && Math.abs(ileri) > 0.55 + u * 0.4) { if (ileri > 0) a.on = true; else b.on = true; continue; }
        if (!a.onde || !b.onde || u < 0.55 || u > 2.15 || Math.abs(ileri) > 0.95) continue;
        const f = Math.max(-0.34, Math.min(0.34, ileri * 0.5)), q = u > W * 1.16 ? Math.min(0.40, (u - W * 1.16) * 0.5) * Math.sign(yan) : 0, gx = c * f - n * q, gy = n * f + c * q;
        a.hx += gx; a.hy += gy; b.hx -= gx; b.hy -= gy; const e = Math.min(1.16, Math.max(1, u / W)); if (e > a.hb) a.hb = e; if (e > b.hb) b.hb = e;
        a.hyon += sar(y - a.hyon) * 0.35; b.hyon += sar(y - b.hyon) * 0.35;
      }
      const l = Math.sqrt(a.hx * a.hx + a.hy * a.hy); if (l > 0.42) { a.hx *= 0.42 / l; a.hy *= 0.42 / l; }
    }
  }

  /**
   * Kim öne diker, kim arkasına kaldırır. Önünde dost duran (düşmanla burun buruna değilse) ve kalkanı bir dostun başını, göğsünü örtecek olan arkasına alır.
   * Karar üç yoklama (0,3 sn; yürürken altı) sürerse değişir: gidip gelmez. ilk: duvar yeni kuruluyor, hemen yerleşir
   */
  _saf(ilk) {
    const L = this.S.items; if (ilk) this._komsular();
    for (let i = 0; i < L.length; i++) {
      const s = L[i]; if (!s.live || s.k !== 1 || s.bey) continue;
      s.ort = this._ortme(s); if (s.sik > 0) { if (s.onde) s.bek = 9; s.sik -= 0.1; }
      const onde = s.sik <= 0 && !(s.on && s.dus > 1.25) && s.ort < (s.onde ? 0.30 : 0.18);
      if (onde === s.onde) s.bek = 0; else if ((ilk && s.t < 0) || ++s.bek > (s.tasi ? 5 : 2)) { s.onde = onde; s.bek = 0; if (ilk && s.t < 0) s.ard = onde ? 0 : 1; }
    }
  }

  /** Kalkan tam boyuyla önde dursa, arkasında kalan dostların baş ve göğsünün en çok ne kadarını örter (0..1). Kuzeye bakan kalkan zaten askerin ardındadır */
  _ortme(s) {
    if (Math.sin(s.hyon) < -0.42) return 0;
    const c = Math.cos(s.hyon), pk = Math.max(0.46, Math.min(s.pay, s.dus - 0.46)), b = s.boy * this.uz, x = s.x + c * pk * MX; B[0] = s.y + Math.sin(s.hyon) * pk * MY; B[1] = 0; this._yy(s); const y = B[0], w = EN * 0.5 * b * MX * Math.max(0.70, Math.abs(Math.sin(s.hyon))), t = y - YUK * 0.92 * b * MY;
    let en = 0;
    for (let i = 0; i < this.un; i++) {
      const X = this.ux[i], Y = this.uy[i], h = this.uh[i]; if (Y > y || this.ue[i] !== s.ekip || (X === s.x && Y === s.y)) continue;
      const W = Math.min(18, this.uw[i]), ox = Math.min(X + W, x + w) - Math.max(X - W, x - w), oy = Math.min(Y - h * 0.42, y) - Math.max(Y - h, t);
      if (ox > 0 && oy > 0) en = Math.max(en, ox / (2 * W) * oy / (h * 0.58));
    }
    return en;
  }

  ciz(dt) {
    const S = this.scene, cam = S.cameras.main, P = this.S;
    this.zoom = cam.zoom; this.now = S.time.now * 0.001; this.ts = store.timeScale || 1;
    this.uz = Math.min(1.72, Math.max(1, 0.44 / cam.zoom)); this.kart = cam.zoom >= 0.105 ? 1 : 0;
    this._sancaklar(); if (this._gerek()) this._birimler(); else { this.un = 0; this.kare++; } this.dt = dt; this.hiz = 1 - Math.exp(-dt * 9);
    if (this.bekN) { for (let i = 0; i < this.bekN; i++) { const u = S.unitSprites.get(this.bek[i]); if (u?.kor) this._vurusEkle(u, true, false, 0x8a8a8a, 0.05, u.kor.hyon); } this.bekN = 0; }      // okun kendisi gelmedi (ekran dışından)
    this.say = 0; this.P.n = 0;
    if (P.count) {
      if (this.now > this.kom || this.now < this.kom - 1) {                                   // saniyede on kez: yönler ve komşular
        this.kom = this.now + 0.1;
        for (let i = 0; i < this.obek.cap; i++) { const o = this.obek.items[i]; if (o.live) { if (o.bit + 1 < store.elapsed) this.obek.drop(o); else this._obekYon(o); } }
        for (let i = 0; i < P.cap; i++) { const s = P.items[i]; if (s.live && s.k === 1) this._tehdit(s); }
        const v = cam.worldView;                                                              // yapılar yerinde durur: kamera durgunsa daha seyrek
        if (this.now > this.yapT || this.now < this.yapT - 1 || v.x !== this.vx0 || v.y !== this.vy0 || S.structObjs !== this.yapL) { this.yapT = this.now + 0.35; this.yapL = S.structObjs; this._yapilar(); }
        this._komsular(); this._saf(false); this._seyrelt();
      }
      for (let i = 0; i < P.cap; i++) if (P.items[i].live) this._adim(P.items[i]);
    }
    if (this.vurus.count) for (let i = 0; i < this.vurus.cap; i++) { const v = this.vurus.items[i]; if (!v.live || (v.t -= dt) > 0) continue; this.vurus.drop(v); if (v.s.live && v.s.seri === v.seri && v.s.k === 1) this._karsila(v); }
    if (!this.sayfa.hazir || !this.kart) { this._parcaciklar(dt, false); return; }
    kabIsik(S, this.yer, false); kabIsik(S, this.on, false);
    this._izler(dt);
    this._yaz();
    this._parcaciklar(dt, true);
    this._kapat();
  }

  /** Bir askerin karesi: durum, yaylar, çizilecek parçalar */
  _adim(s) {
    const dt = this.dt, u = s.u, var_ = s.gor === this.kare, wall = var_ && u.wall, ral = var_ && (u.ral || (s.bey && this.boru.count > 0 && this._caliyor(u.ownerId)));
    // ---- zarflar
    s.cry += ((var_ && u.cry ? 1 : 0) - s.cry) * Math.min(1, dt * 7); if (s.cry < 0.01 && !u.cry) s.cry = s.cryT = 0; else s.cryT += dt;
    s.calar = ral; if (ral && !s.ral) this.kom = 0;                // boru yeni çaldı: flamayı kimin taşıyacağı hemen seçilir
    const sf = var_ && this.sn > 0 && this._sifada(u); let z = s.ral + (ral ? dt / 0.24 : -dt / 0.2); s.ral = z < 0 ? 0 : z > 1 ? 1 : z; z = s.sifa + (sf ? dt / 0.4 : -dt / 0.5); s.sifa = z < 0 ? 0 : z > 1 ? 1 : z;
    // Üst üste binen etkiler: ikincisinde yarım, üçüncüsünde tam. Komutanınki hiç kısılmaz
    const c = (s.k === 1 ? 1 : 0) + (u.cry ? 1 : 0) + (ral ? 1 : 0) + (sf ? 1 : 0); s.yuk += ((s.bey || c < 2 ? 0 : c < 3 ? 0.5 : 1) - s.yuk) * Math.min(1, dt * 5);
    // ---- kalkan
    if (s.k === 0 && wall) {                                 // olayı görmedik (görüşe yeni girdi, komutan gözünden dönüş): dikili bulunur
      for (let i = 0; i < this.obek.cap; i++) { const o = this.obek.items[i]; if (o.live && o.ekip === s.ekip && o.bit > store.elapsed) { s.ob = o; s.sure = o.sure; s.kalan = o.bit - store.elapsed; } }
      if (!s.ob) { const e = ETKI.shieldwall, k = e.bit - store.elapsed; s.sure = e.on && !s.foe && k > 0 ? e.sure : 5; s.kalan = e.on && !s.foe && k > 0 ? k : 2.5; }      // komutan gözünde basıldı: süre arayüz şeridinden
      s.q = 0.5; s.isi = 1; this._dik(s, VUR + 0.2);
    }
    if (s.k === 1) {
      s.t += dt; s.okT += dt; s.kalan = Math.max(0, s.kalan - dt * this.ts); this.say++;
      if (s.ob && s.ob.live) { const e = s.ob.bit - store.elapsed; if (Math.abs(e - s.kalan) > 0.5) s.kalan = Math.max(0, e); }
      if (!var_ || (!u.wall && s.t > 0.7)) { s.k = 2; s.cik = var_ ? -(1 - s.q) * 0.24 : 0; s.seri++; this.say--; }
    } else if (s.k === 2) { s.cik += dt; if (wall && s.cik < 0) { s.k = 1; } else if (s.cik > SOK) s.k = 0; }
    if (!s.k && !s.cry && !s.ral && !s.sifa) { if (!var_ || !(u.wall || u.cry || ral || sf)) { this.S.drop(s); return; } }
    if (!var_ && !s.k) { this.S.drop(s); return; }
    if (s.k) this._kalkanAdim(s, var_);
    if (!var_ || !u.spr.visible || u.disi) return;
    if (s.cry > 0) this._naraAdim(s);
    let f = s.fl + (s.tas && ral ? dt / 0.22 : -dt / 0.18); s.fl = f < 0 ? 0 : f > 1 ? 1 : f; if (!s.fl && !s.tas) s.kat = -1;
    if (s.ral > 0 && s.fl > 0) this._flamaAdim(s);
  }

  /**
   * Yönü ve bakan yüzü. Hedefe aynı yüzle varılabiliyorsa o yandan döner (öne bakan güneyden, arkası dönük olan kuzeyden dolaşır); yüz değişecekse kalkan CEV sürede
   * kenarına daralır, dar anda öbür yüzüyle açılır. Bekleme dolmadan yön, o yüzün sınırında durur
   */
  _don(s) {
    const dt = this.dt, hiz = this.hiz, GN = Math.PI / 2, f = sar(s.yon - GN), hf = sar(s.hyon - GN), g = sar(s.yon + GN), hg = sar(s.hyon + GN);
    let d = !s.arka && Math.abs(hf) < CEV_ARD ? hf - f : s.arka && Math.abs(hg) < Math.PI - CEV_ON ? hg - g : sar(hf - f);
    let y = sar(f + d * hiz), m = Math.abs(y); const i = y < 0 ? -1 : 1;
    if (!s.arka && m > CEV_ARD + 0.08) m = CEV_ARD + 0.08; else if (s.arka && m < CEV_ON - 0.08) m = CEV_ON - 0.08;
    s.yon = sar(GN + i * m); s.cevT -= dt;
    if (!s.cev && s.cevT <= 0 && (s.arka ? m < CEV_ON : m > CEV_ARD)) { s.cev = s.arka ? -1 : 1; s.cevT = CEV + CEV_ARA; }
    if (s.cev) { s.yuz += s.cev * dt / CEV; s.arka = s.yuz > 0.5; if (s.yuz <= 0 || s.yuz >= 1) { s.yuz = cl(s.yuz); s.cev = 0; } }
  }

  /** Komutanın yan kalkanı (i: −1, 1): yana, öne kayması (m) ve yönü. Yana bakışta üçü alt alta kenar kenara gelir; kuzeydeki atın ardında, güneydeki armanın dibinde durur */
  _kol(s, i) {
    const c = Math.cos(s.yon), k = Math.max(0, (Math.abs(c) - 0.45) / 0.55), gun = i * c > 0;
    this.kY = i * (1.30 + (gun ? 0.10 : -0.06) * k); this.kP = -0.16 * (1 - k); this.kA = i * 0.30 * (1 - 0.7 * k); this.kS = k;
  }

  _kalkanAdim(s, var_) {
    const u = s.u, dt = this.dt, hiz = this.hiz;
    // yön: hedefe doğru yumuşak döner
    this._don(s);
    s.kx += (s.hx - s.kx) * hiz; s.ky += (s.hy - s.ky) * hiz; s.kb += (s.hb - s.kb) * hiz;
    if (s.k === 1) { const h = s.onde ? 0 : 1; if (s.ard !== h) { const e = s.ard; s.ard = h ? Math.min(1, e + dt / 0.20) : Math.max(0, e - dt / 0.16); if (s.vurdu) { if (e === 0) s.seri++; if (!s.ard) { s.isi = Math.max(s.isi, 1.4); this._izVur(s, 0.6); } } } }      // sıraya girer ya da öne diker
    // yürürken yerden kalkar, durunca yeniden vurur
    const yuru = var_ && s.t > 0.4 && (u.vMs || 0) > (s.tasi > 0.5 ? 0.22 : 0.45);
    if (yuru) { if (s.tasi < 0.05) s.seri++; s.tasi = Math.min(1, s.tasi + dt / 0.16); } else if (s.tasi > 0) { s.tasi = Math.max(0, s.tasi - dt / 0.09); if (!s.tasi && s.k === 1 && !s.ard) this._izVur(s, 0.6); }
    const pk = Math.max(s.bey ? 0.80 : 0.46, Math.min(s.pay, s.dus - 0.46)); s.pk = s.pk < 0 ? pk : s.pk + (pk - s.pk) * hiz;      // dibindeki düşmanın üstüne binmez, araya girer
    // yaylar
    const dts = Math.min(dt, 0.033); s.vgeri += (-s.geri * 420 - s.vgeri * 26) * dts; s.geri += s.vgeri * dts; s.vsal += (-s.sal * 520 - s.vsal * 15) * dts; s.sal += s.vsal * dts;
    s.parla = Math.max(0, s.parla - dt / 0.16); s.vur -= dt;       // art arda vuruşta parıltı üst üste binmez: her biri ayrı okunur
    s.isi += (1 - s.isi) * Math.min(1, dt * 3.5);
    for (let i = 0; i < s.okSay; i++) s.ok[i * OKB + 3] += dt;
    if (s.k === 1 && s.t < 0) return;
    if (s.k === 1 && !s.vurdu && s.t >= VUR) { s.vurdu = true; s.isi = 2; s.vsal += 3.2; if (!s.ard) this._izVur(s, s.bey ? 1.8 : 1); }
    if (var_ && (!u.spr.visible || u.disi)) return;
    // ---- hareket: kaldır → vur → otur; çıkışta sök → sırta topla
    let kal = 0, boy = 1, a = 1, sy = 1, yak = 0;
    if (s.k === 1 && s.t < VUR + 0.16) {
      if (s.t < KALDIR) { const p = s.t / KALDIR; kal = 0.62 * Math.sin(p * Math.PI / 2); boy = 0.62 + 0.40 * p; a = cl(p * 2.6); yak = 1 - p; }
      else if (s.t < VUR) { const p = (s.t - KALDIR) / (VUR - KALDIR); kal = 0.62 * (1 - p * p); boy = 1.02; sy = 1 + 0.06 * p; }
      else { const p = (s.t - VUR) / 0.16; sy = 1 - 0.12 * Math.sin(p * Math.PI) * (1 - p * 0.5); }
    }
    if (s.k === 2 && s.cik > 0) { const p = s.cik / SOK; if (p < 0.3) { kal = 0.30 * Math.sin(p / 0.3 * Math.PI / 2); } else { const q = yumusak((p - 0.3) / 0.7); kal = 0.30 + 0.35 * q; boy = 1 - 0.62 * q; yak = q * 0.92; a = 1 - cl((q - 0.55) / 0.45); } if (!var_) { kal *= 0.3; yak = 0; } }
    if (s.tasi) kal += yumusak(s.tasi) * (0.15 + (calm?.matches ? 0 : 0.045 * Math.sin(this.now * 11 + s.no)));
    const ar = yumusak(s.ard), uz = this.uz, b = s.boy * boy * uz * (1 - (1 - ARD_BOY / (1 + (uz - 1) * 0.35)) * ar), g = Math.min(1.5, 0.5 + uz * 0.5) * (1 - 0.26 * s.yuz);
    if (s.cev) kal += 0.12 * Math.sin(s.yuz * Math.PI);        // dönerken yerden kalkar
    if (ar) kal += (ARD_KAL * uz + (calm?.matches ? 0 : 0.018 * Math.sin(this.now * 2.6 + s.no * 1.7))) * ar + 0.22 * Math.sin(ar * Math.PI) * (ar < 1 ? 1 : 0);
    A[4] = kal; A[5] = a; A[6] = sy; A[7] = yak;
    if (s.bey) {
      for (let i = -1; i < 2; i += 2) { this._kol(s, i); A[0] = s.yon + this.kA; A[1] = (s.pk + this.kP) * g; A[2] = this.kY * b; A[3] = b; A[8] = this.kS; this._parca(s, 0); }
      A[0] = s.yon; A[1] = s.pk * g; A[2] = 0; A[3] = b / (BOY * 1.12) * BOY_ARMA; A[8] = 0; this._parca(s, 1);
    } else { A[0] = s.yon; A[1] = s.pk * g * (1 - ar); A[2] = 0; A[3] = b; A[8] = 0; this._parca(s, 0); }
  }

  _izVur(s, guc) {
    s.seri++; const g = Math.min(1.5, 0.5 + this.uz * 0.5);
    for (let i = s.bey ? -1 : 0; i < (s.bey ? 2 : 1); i++) {
      if (i) this._kol(s, i); else this.kY = this.kP = this.kA = this.kS = 0;
      const yon = s.yon + this.kA, l = this.kY * s.boy * this.uz, p = (s.pk + this.kP) * g;
      const m = Math.cos(s.yon), k = Math.sin(s.yon);
      B[0] = s.y + (k * p + m * l + s.ky) * MY; B[1] = this.kS; this._yy(s);
      this._yereVur(s, s.x + (m * p - k * l * (1 - 0.7 * this.kS) + s.kx) * MX, B[0], yon, (s.bey && !i ? 1.45 : s.boy) * Math.min(1.4, this.uz), i ? guc * 0.6 : guc);
    }
  }

  /** Kalkanın dibi: ön yüz askerin önünde, arka yüz arkasında kalır. Yana bakan kalkan aynı hizada duranın (sıradaki dost, karşısındaki düşman) arkasında kalır, onu örtmez */
  _yy(s) {                       // B[0]: dibin y'si, B[1]: yan payı → B[0]
    const y = B[0], yan = B[1], ard = Math.min(y, s.y - 3); if (s.ard > 0.5) { B[0] = ard; return; }
    const c = Math.abs(Math.cos(s.yon)), on = Math.max(y, s.y + 4) - (c > 0.80 ? 7 + 6 * (c - 0.80) : 0), z = on + (ard - on) * yumusak(s.yuz);
    B[0] = z + (y - z) * yan;                    // yan: komutanın yan kalkanı kendi yerinde durur, atın önüne çekilmez
  }

  /** A: yön, öne pay, yana kayma (m), boy, yükseklik, saydamlık, dikey esneme, askere yaklaşma, yan payı */
  _parca(s, cins) {
    const P = this.P, n = P.n; if (n >= MAKS_PARCA) return;
    const yon = A[0], pay = A[1], yan = A[2], boy = A[3], kal = A[4], a = A[5], sy = A[6], yak = A[7], yk = A[8];
    const c = Math.cos(s.yon), k = Math.sin(s.yon), p = (pay + s.geri) * (1 - yak), l = yan * (1 - yak);
    const x = s.x + (c * p - k * l * (1 - 0.7 * yk) + s.kx * (1 - yak)) * MX; B[0] = s.y + (k * p + c * l + s.ky * (1 - yak)) * MY; B[1] = yk; this._yy(s); const y = B[0];
    // Kare: güneyden sapma. Kenardan bakışta (doğu, batı) yüzü okunur kalsın diye en çok 45° döner
    let f = sar(yon - Math.PI / 2), ay = f > 0 ? 1 : 0; f = Math.abs(f);
    let e = 0; if (s.arka) { e = ON; for (let i = ON + 1; i < AC.length; i++) if (Math.abs(AC[i] - f) < Math.abs(AC[e] - f)) e = i; } else e = Math.min(ON - 1, Math.round(f / AC[1]));
    P.cins[n] = cins; P.s[n] = s; P.x[n] = x; P.y[n] = y; P.kal[n] = kal; P.boy[n] = boy; P.kare[n] = e; P.ay[n] = ay; P.a[n] = a; P.sy[n] = sy; P.ge[n] = cins || s.bey ? 1 : 1 + (s.kb - 1) * (1 - yak) * (1 - s.ard); P.sira[n] = cins ? 1e7 : y; P.eg[n] = s.sal * 9; P.n = n + 1;
    // Derinlik aralığı. Önde duran kalkan: kendi askerinin ve arkasındakilerin üstünde, önündekilerin altında. Askerin ardındaki kalkan: bütün dostların altında
    const ard = s.arka || s.ard > 0.5, w = (cins ? 0.78 : EN * 0.5) * boy * P.ge[n] * MX * Math.max(0.55, Math.abs(Math.cos(AC[e]))), alt = y - kal * MY, t = alt - (cins ? 2.05 : YUK) * boy * MY;
    const geride = !cins && s.bey && (pay < 0.45 || y < s.y - 6);                   // düşman burnunun dibinde: yan kalkan atın gövdesine denk gelir, komutanı örtmesin diye ardına geçer; arma önde kalır. Yana bakışta kuzeydeki de atın ardındadır
    let lo = ard || geride ? -UST : s.y, hi = ard || geride ? s.y - 0.5 : UST;
    for (let i = 0; i < this.un; i++) {
      const X = this.ux[i], Y = this.uy[i], W = this.uw[i], h = this.uh[i], dost = this.ue[i] === s.ekip;
      if (X + W < x - w || X - W > x + w || Y < t || Y - h > alt || (ard && dost) || (X === s.x && Y === s.y)) continue;
      if (Y <= y) { if (Y > lo && !(dost && Y - t < h * 0.32)) lo = Y; } else if (Y < hi && (Y > s.y || (dost && !s.bey)) && alt - (Y - h) > h * 0.22) hi = Y;      // yalnız ayağı ya da tepesi değen sırayı bölmez; aynı hizadaki düşman kalkanı kendi sahibinin (atın boynunun) arkasına itmez
    }
    B[0] = lo < -1e7 ? lo : derinlik(lo); B[1] = hi > 1e7 ? hi : derinlik(hi); B[2] = x - w; B[3] = x + w; B[4] = t; B[5] = alt; this._yapiArasi(n, s);
    if (s.cev) P.ge[n] *= Math.max(0.10, Math.abs(Math.cos(s.yuz * Math.PI)));
  }

  /** Yapı ve ağaç: askeri önündeyse kalkan da önünde, arkasındaysa kalkan da arkasında. Asker sırasından önce gelir */
  _yapiArasi(n, s) {             // B: derinlik alt ve üst sınırı, kutu x0, x1, y0, y1
    const z = derinlik(s.y), P = this.P, lo0 = B[0], hi0 = B[1], x0 = B[2], x1 = B[3], y0 = B[4], y1 = B[5]; let lo = lo0, hi = hi0;
    const px = (x1 - x0) * 0.15, py = (y1 - y0) * 0.12; let ylo = -UST, yhi = UST;            // kutuların köşesi boştur: ucu değen yapı sayılmaz
    for (let i = 0; i < this.yn; i++) {
      if (this.yx1[i] < x0 + px || this.yx0[i] > x1 - px || this.yy1[i] < y0 + py || this.yy0[i] > y1 - py) continue;
      const d = this.yd[i]; if (d > z) { if (d < yhi) yhi = d; } else if (d > ylo) ylo = d;
    }
    if (yhi < hi) hi = yhi; if (ylo > lo) lo = ylo;
    P.ylo[n] = ylo; P.yhi[n] = lo0 < -1e7 ? Math.min(yhi, z) : yhi;        // çiğnenmeyen sınırlar: yapılar ve (kalkan arkadaysa) askerin kendisi
    P.yap[n] = s.bey || lo > lo0 || hi < hi0 ? 1 : 0; if (lo > hi - 0.3) lo = hi - 0.3;
    P.lo[n] = lo; P.hi[n] = hi;
  }

  _naraAdim(s) {
    // Pençe izi basılan yerde kalır; asker yürüdükçe ardında yenisi açılır, eskisi kül olup dağılır
    const dx = (s.x - s.cx) / MX, dy = (s.y - s.cy) / MY;
    if (s.u.cry && dx * dx + dy * dy > (s.bey ? 2.6 : 2.0)) {
      const m = this.iz.take(); s.cx = s.x; s.cy = s.y; s.cseri++;
      m.pence = true; m.no = s.cseri & 1; m.x = s.x; m.y = s.y + 9; m.yon = (rnd(s.no, s.cseri) - 0.5) * 0.6; m.r = (s.bey ? 1.6 : 0.78) * Math.min(1.5, this.uz); m.t = 0; m.son = -1; m.sahip = s; m.seri = s.cseri;
      if (this.zoom > 0.25) for (let i = 0; i < (IS_MOBILE ? 1 : 3); i++) { const k = this.kes.take(), a = rnd(s.no + i, this.now) * TAU; k.x = s.x; k.y = s.y; k.z = 0.05; k.vx = Math.cos(a) * 1.7; k.vy = Math.sin(a) * 1.7; k.vz = 2 + rnd(i, this.now) * 1.6; k.t = 0; k.dur = 0.55; k.r = 0.3 + 0.35 * rnd(i, s.no); k.f = i; }
    }
  }

  /**
   * Boru flamasını kim taşır. Komutan her zaman; seyrek dizilişte herkes; yanaşık kalabalıkta aralarında FL_ARA olan askerler (üç dört askerde bir), sıra kalkansızlarda.
   * Taşıyan, yanına çok sokulan olmadıkça bırakmaz. Komşu iki flama iki ayrı yüksekliktedir
   */
  _seyrelt() {
    const L = this.S.items, T = this.tasiyan, buy = Math.min(1.3, 0.5 + this.uz * 0.5); let n = 0, var_ = false;
    for (let i = 0; i < L.length; i++) { const s = L[i]; s.sec = false; if (s.live && s.calar && s.gor === this.kare) var_ = true; else s.tas = false; }
    if (!var_) return;
    for (let g = 0; g < 5; g++) for (let i = 0; i < L.length; i++) {            // öncelik: komutan · taşıyan · kalkansız · kalkanlı taşıyan · kalkanlı
      const s = L[i]; if (!s.live || s.sec || !s.calar || s.gor !== this.kare || n >= T.length || g !== (s.bey ? 0 : (s.k === 1 ? 3 : 1) + (s.tas ? 0 : 1))) continue;
      let kom = 0; if (!s.bey) for (let j = 0; j < L.length && kom < 3; j++) { const o = L[j]; if (o === s || !o.live || !o.calar || o.ekip !== s.ekip) continue; const dx = (o.x - s.x) / MX, dy = (o.y - s.y) / MY; if (dx * dx + dy * dy < 4.6) kom++; }
      const ara = (kom < 3 ? FL_SEYREK : FL_ARA * (1 + 0.35 * s.yuk)) * buy * (s.k === 1 ? 1.25 : 1) * (s.tas ? 0.72 : 1); let olur = true, en = 14, kat = 1;
      for (let j = 0; j < n && olur && !s.bey; j++) {
        const o = T[j]; if (o.ekip !== s.ekip) continue;
        const dx = (o.x - s.x) / MX, dy = (o.y - s.y) / MY * (o.bey && o.y < s.y ? 0.6 : 1), d = dx * dx + dy * dy, r = o.bey ? Math.max(ara, 1.7 * buy) : ara; if (d < r * r) olur = false; else if (d < en) { en = d; kat = o.kat > 0 ? 0 : 1; }
      }
      s.tas = olur; if (!olur) continue;
      s.sec = true; T[n++] = s; if (s.bey) s.kat = 1; else if (s.kat < 0) { s.kat = kat; s.flK = kat * FL_KAT; s.flB = this._flamaBoy(s, kom); } s.yog = kom > 2;
    }
    for (let i = 0; i < n; i++) T[i] = null;
  }

  _flamaBoy(s, kom) { return s.bey ? 1.16 : s.k === 1 ? 0.62 : kom < 3 ? 0.92 : 0.86 - 0.12 * s.yuk; }

  _flamaAdim(s) {
    const P = this.P, n = P.n, u = s.u; if (n >= MAKS_PARCA) return;
    // Hepsi borunun gösterdiği yere bakar; bez, can çubuğunun üstünde dalgalanır
    let dx = 0; for (let i = 0; i < this.boru.cap; i++) { const b = this.boru.items[i]; if (!b.live) continue; if (b.bit < store.elapsed) this.boru.drop(b); else if (b.sahip === u.ownerId) dx = b.x - s.x; }
    if (Math.abs(dx) > 40) s.flX = dx > 0 ? 1 : -1; else if (!dx) { dx = u.targetX - u.curX; if (Math.abs(dx) > 4) s.flX = dx > 0 ? 1 : -1; else if (Math.abs(u.fx) > 0.35) s.flX = u.fx > 0 ? 1 : -1; }
    const uz = this.uz, p = Math.min(s.ral, s.fl), e = p < 1 && s.calar && s.tas ? 1 + 0.22 * Math.sin(p * Math.PI) : 1, k = Math.min(1, this.dt * 6);
    s.flB += (this._flamaBoy(s, s.yog ? 3 : 0) - s.flB) * k; s.flK += (Math.max(0, s.kat) * FL_KAT - s.flK) * k;
    const x = s.x - s.flX * (s.bey ? 26 : s.k === 1 ? 13 : 7), y = s.y + 1, kal = (s.h - (s.bey ? 14 : 18)) / MY + s.flK * uz + (p - 1) * 0.5;
    P.cins[n] = 2; P.s[n] = s; P.x[n] = x; P.y[n] = y; P.kal[n] = kal; P.ge[n] = 1; P.boy[n] = s.flB * uz * Math.min(1, 0.35 + p) * e; P.a[n] = Math.min(1, p * 2.5); P.kare[n] = 0; P.ay[n] = s.flX > 0 ? 0 : 1;
    P.sira[n] = y; P.n = n + 1; const w = 60 * uz, t = s.y - kal * MY; B[0] = derinlik(s.y); B[1] = UST; B[2] = x - w; B[3] = x + w; B[4] = t - 75 * uz; B[5] = t; this._yapiArasi(n, s);
  }

  /** En az sayıda derinlik: aralıklar üst uca göre sıralanır, ilk aralığın ucu ortak nokta olur. Dilim biterse kalan parça, önündekinin (hi) altında kalan en öndeki dilime girer */
  _dilimle() {
    const P = this.P, n = P.n, H = this.sHi, Y = this.sY, N = this.nokta;
    for (let i = 0; i < n; i++) {
      let j = i - 1; const h = P.hi[i], y = P.sira[i];
      while (j >= 0 && P.hi[H[j]] > h) { H[j + 1] = H[j]; j--; } H[j + 1] = i;
      j = i - 1; while (j >= 0 && P.sira[Y[j]] > y) { Y[j + 1] = Y[j]; j--; } Y[j + 1] = i;
    }
    let k = 0, uc = -UST;
    for (let i = 0; i < n; i++) {
      const e = H[i];
      if (!k || (P.lo[e] >= uc && k < (P.yap[e] ? DILIM : DILIM_ASKER))) { uc = P.hi[e]; N[k++] = -UST; }
      else if (P.lo[e] >= uc && P.s[e].ard < 0.5 && !P.s[e].bey && P.cins[e] === 0 && P.s[e].k === 1 && P.s[e].t > VUR + 0.2) P.s[e].sik = 2.5;       // sırasına dilim kalmadı: asker kalkanını arkasına alır (_saf). Dikilirken sayılmaz: o an kalkan askerin üstündedir, herkes birbirini böler
      P.dil[e] = k - 1; if (P.lo[e] < uc && P.lo[e] > N[k - 1]) N[k - 1] = P.lo[e];
    }
    // Altında yalnız üst sınırı olanlar (askerin ardındakiler): sınırın hemen altı
    for (let i = n - 1; i >= 0; i--) { const e = H[i], d = P.dil[e]; if (N[d] < -1e7) N[d] = P.hi[e] > 1e7 ? derinlik(P.y[e]) : P.hi[e] - 0.3; else if (N[d] >= P.hi[e]) N[d] = P.hi[e] - 0.3; }
    return k > DILIM_COK ? this._birlestir(k) : k;
  }

  /** e parçası N derinliğinde çizilirse bozulan sıra: yapıyla ya da arkasında durduğu askerle 1000; kendi askeriyle 3 (arma 40), başka askerle 1 */
  _bedel(e, N) {
    const P = this.P, s = P.s[e]; if (N <= P.ylo[e] || N >= P.yhi[e]) return 1000;
    return N >= P.hi[e] ? (P.cins[e] === 1 ? 6 : 1.5) : N > P.lo[e] ? 0 : P.lo[e] > -1e7 && N < derinlik(s.y) ? (P.cins[e] === 1 ? 40 : 3) : 1;
  }

  /** Araya yapı girince dilim çoğalır: aynı yapının önünde ya da ardında kalan komşu iki dilim, sıra en az bozulacak biçimde birleşir. Yapının yanlış yüzüne geçecekse birleşmez */
  _birlestir(k) {
    const P = this.P, N = this.nokta, n = P.n;
    while (k > DILIM_COK) {
      let en = 1000, yer = -1, Z = 0;
      for (let d = 0; d < k - 1; d++) for (let q = 0; q < 2; q++) {
        const z = N[d + q]; let b = 0;
        for (let e = 0; e < n && b < en; e++) if (P.dil[e] === d || P.dil[e] === d + 1) b += this._bedel(e, z);
        if (b < en) { en = b; yer = d; Z = z; }
      }
      if (yer < 0) break;
      for (let e = 0; e < n; e++) if (P.dil[e] > yer) P.dil[e]--;
      N[yer] = Z; k--; for (let d = yer + 1; d < k; d++) N[d] = N[d + 1];
    }
    return k;
  }

  _yaz() {
    const k = this._dilimle(), P = this.P, g = this.on, Y = this.sY, n = P.n;
    this._son = 0; this.dilSay = k;
    if (!k && !this.kiv.count && !this.kes.count && !this.S.count) { for (let d = 0; d < this.dilim.length; d++) if (this.dilim[d].visible) this.dilim[d].setVisible(false); return; }
    for (let d = 0; d < Math.max(1, k); d++) {
      if (d) { const D = this.dilim[d - 1]; D.bas = g.n; this._son = d; }
      for (let i = 0; i < n; i++) { const e = Y[i]; if (P.dil[e] === d) this._parcaCiz(e); }
      if (d) this.dilim[d - 1].son = g.n; else this._bir = g.n;
      const z = k ? this.nokta[d] + 0.15 : derinlik(this.scene.cameras.main.worldView.bottom), G = d ? this.dilim[d - 1] : g; if (Math.abs(G.depth - z) > 0.01) G.setDepth(z);
    }
    for (let d = 0; d < this.dilim.length; d++) { const v = d < k - 1; if (this.dilim[d].visible !== v) this.dilim[d].setVisible(v); }
    // Askerin üstündeki soluk ve ışık en üst dilimde
    for (let i = 0; i < this.S.cap; i++) { const s = this.S.items[i]; if (s.live && s.gor === this.kare && s.u.spr.visible) { if (s.cry > 0) this._naraCiz(s); if (s.sifa > 0) this._sifaCiz(s); } }
  }

  /** Son dilimin ucu parçacıklarla birlikte kapanır; ana katman yalnız ilk dilimi çizer */
  _kapat() { const g = this.on; if (this._son) { this.dilim[this._son - 1].son = g.n; g.n = this._bir; } this._son = 0; }

  _parcaCiz(e) {
    const P = this.P, g = this.on, K = this.sayfa.k, s = P.s[e], c = P.cins[e], x = P.x[e], y = P.y[e], b = P.boy[e], a = P.a[e], f = P.kare[e], ay = P.ay[e] === 1, kal = P.kal[e], ge = P.ge[e];
    if (c === 2) {
      const kr = (this.now * 13 + s.no * 3) % K.flama.n | 0;
      g.ek(); Q[0] = Q[1] = Q[3] = 0; Q[2] = s.bey ? 1 : 0; g.turQ(FLAMA); Q[0] = a; g.renkQ(s.u.ownerColor); Q[0] = x; Q[1] = y - kal * MY; Q[2] = b; Q[3] = 1; g._dikQ(K.flama, kr, ay);
      const yer = this.yer; yer.ek().tur(KAB.GOLGE); Q[0] = 0.38 * a; yer.renkQ(0); Q[0] = x + 0.4 * MX; Q[1] = y - 0.15 * MY; Q[2] = b; Q[3] = 1; yer._golgeQ(K.flama, kr, ay);
      return;
    }
    const k = c ? K.arma : K.kalkan, yer = this.yer, sv = s.k === 2 || s.t < VUR ? 0 : Math.min(1, (s.t - VUR) / 0.22, s.kalan / s.sure), Yk = y - kal * MY, gb = c ? 1.35 : 1;
    // gölge: yerde kalır, kalkan yükseldikçe kayar ve incelir
    yer.ek();
    if (this.zoom > 0.16) { yer.tur(KAB.GOLGE); Q[0] = 0.62 * a * Math.min(1, 0.25 + ge) / (1 + kal); yer.renkQ(0); Q[0] = x + kal * GOLGE_X * MX; Q[1] = y + kal * GOLGE_Y * MY; Q[2] = b; Q[3] = 1; yer._golgeQ(k, f, ay); }
    yer.tur(KAB.LEKE, 0, 0, 0.35); Q[0] = 0.62 * a * Math.max(0, 1 - kal * 1.4); yer.renkQ(0x0a0703); Q[0] = x + 5; Q[1] = y - 1; Q[2] = 0.62 * b * ge * gb; Q[3] = 0; Q[4] = 0.30 * b * gb; yer._elipsQ();
    Q[0] = s.isi * (calm?.matches ? 0.9 : s.kalan < 1.1 && s.k === 1 ? 0.75 + 0.25 * Math.sin(this.now * 17) : 0.9); Q[1] = 0; Q[2] = (s.foe ? 0.5 : 0) + (f < ON ? 0 : 0.25); Q[3] = s.parla * 0.85; g.turQ(KALKAN);
    Q[0] = a; g.renkQ(s.u.ownerColor); Q[0] = sv; g.ekQ(); Q[0] = x; Q[1] = Yk; Q[2] = b * ge; Q[3] = P.sy[e] / ge; g._dikQ(k, f, ay);
    Q[0] = P.eg[e] * b; this._uc(g);
    if (this.zoom < 0.17) return;
    if (f < ON && s.okSay && s.k === 1 && (c || !s.bey)) this._oklar(s, x, Yk, b * (c ? 1.35 : 1), f, ay, c ? 0.20 : 0, ge);
    if (kal < 0.06 && !s.ard && s.k === 1 && s.t > VUR) g.ek().tur(KAB.ESYA).renk(0xa8917a, a).dik(K.yigin, x, y + 8, b * gb * 0.92, 0, ay);
  }

  /** Son yazılan dikdörtgenin üst kenarı yana kayar (sarsılma) ve yükseklik değeri alır */
  _uc(g) { const kay = Q[0], V = g.V, T = g.T, o = (g.n - 6) * 8; for (let i = 0; i < 4; i++) if (i !== 2) { V[o + i * 8] += kay; T[o + i * 8 + 7] |= 0xff0000; } }

  _oklar(s, x, y, b, f, ay, kavis, ge) {
    const g = this.on, K = this.sayfa.k, c = Math.cos(AC[f]), n = Math.sin(AC[f]), yn = ay ? -1 : 1;
    g.ek().tur(KAB.TAKIM);
    for (let i = 0; i < s.okSay; i++) {
      const o = i * OKB, u = s.ok[o], X = u * EN * 0.5, D = -(0.19 + kavis * 0.3) * (1 - u * u), px = X * c - D * n, py = X * n + D * c, z = s.ok[o + 1] * YUK, yas = s.ok[o + 3];
      const tit = yas < 0.35 ? Math.sin(yas * 95) * (1 - yas / 0.35) * 2.6 : 0;                              // saplanan ok titrer
      g.renk(s.ok[o + 4], 1).dik(K.ok, x + yn * px * MX * b * ge + s.sal * 5, y - (py + z) * MY * b + tit, Math.min(1.3, 0.35 + b * 0.55), s.ok[o + 2] * 6 + f, ay);
    }
  }

  _naraCiz(s) {
    const g = this.on, yer = this.yer, h = s.h, a = s.cry, uz = this.uz, now = this.now, no = s.no, kis = 1 - 0.45 * s.yuk, ilk = Math.exp(-Math.max(0, s.cryT - 0.22) * 4), b = (s.bey ? 0.62 : 0.30) * uz * (0.62 + 0.38 * ilk), geri = -Math.max(-1, Math.min(1, (s.u.targetX - s.u.curX) / 40)) * 10;
    yer.tur(KAB.LEKE, 2, 0, 0); Q[0] = 0.34 * a * kis; yer.renkQ(0xff6a1c); Q[0] = s.x; Q[1] = s.y; Q[2] = Q[4] = (s.bey ? 1.6 : 1.0) * uz; Q[3] = 0; yer._elipsQ();
    // Bağırdığı an kor soluğu omzundan taşar, sonra sırtında kısık bir köz kalır: asker yanıyor gibi görünmesin
    yer.ek(); Q[0] = Q[1] = Q[3] = 0; Q[2] = RT[(no * 7 + 1) & 255]; yer.turQ(SOLUK); Q[0] = a * (0.42 * kis + 0.58 * ilk); yer.renkQ(BEYAZ); Q[0] = s.x + geri * 0.6; Q[1] = s.y - h * (0.58 + 0.10 * ilk); Q[2] = (s.bey ? 0.86 : 0.44) * uz; Q[3] = 0; Q[4] = b; yer._elipsQ();
    // Omuzdan savrulan kor taneleri: nefes gibi kesik kesik
    const say = this.zoom < 0.3 || s.yuk > 0.75 ? 2 : s.bey ? 7 : IS_MOBILE || s.yuk > 0.25 ? 3 : 4; g.ek();
    for (let i = 0; i < say; i++) {
      const f = now * (0.95 + 0.17 * i) + RT[(no * 7 + i + 2) & 255], t = Math.floor(f), p = f - t, r = (0.026 + 0.022 * RT[(t * 5 + i) & 255]) * uz * (1 - p * 0.7), x = s.x + (RT[(t * 11 + no + i) & 255] - 0.5) * h * 0.5 + geri * p * 3 + Math.sin(p * 7 + i * 2 + t) * 5, y = s.y - h * (0.62 + 0.62 * p);
      const c = a * Math.min(1, p * 6) * (1 - p * p);
      g.tur(KAB.LEKE, 2, 0, 0); Q[0] = 0.6 * c; g.renkQ(0xff5a14); Q[0] = x; Q[1] = y; Q[2] = r * 3; Q[3] = 0; Q[4] = r * 4; g._elipsQ();
      g.tur(KAB.LEKE, 2, 0, 0.6); Q[0] = c; g.renkQ(0xffd890); Q[0] = x; Q[1] = y; Q[2] = r; Q[3] = 0; Q[4] = r * 1.5; g._elipsQ();
    }
  }

  _sifaCiz(s) {
    const g = this.on, yer = this.yer, a = s.sifa, uz = this.uz, now = this.now, no = s.no, kis = 1 - 0.55 * s.yuk, yk = (s.u.healFlashUntil || 0) > this.scene.time.now ? 1 : 0.6, b = s.bey ? 1.8 : 1.15;
    yer.tur(KAB.LEKE, 2, 0, 0); Q[0] = 0.46 * a * kis * (0.8 + 0.2 * Math.sin(now * 3 + no)); yer.renkQ(SICAK); Q[0] = s.x; Q[1] = s.y; Q[2] = Q[4] = 0.95 * b / 1.15 * uz; Q[3] = 0; yer._elipsQ();
    yer.ek(); Q[0] = Q[1] = Q[3] = 0; Q[2] = RT[(no * 7 + 3) & 255]; yer.turQ(SIFA); Q[0] = a * kis * (0.62 + 0.38 * yk); yer.renkQ(0xffc46a); Q[0] = s.x; Q[1] = s.y - b * uz * MY * 0.94; Q[2] = 0.66 * b / 1.15 * uz; Q[3] = 0; Q[4] = b * uz; yer._elipsQ(); g.ek();
    const say = s.yuk > 0.75 ? 1 : this.zoom < 0.3 || s.yuk > 0.25 ? 2 : 4;
    for (let i = 0; i < say; i++) {                          // yükselen kor taneleri
      const f = now * (0.55 + 0.12 * i) + RT[(no * 7 + i + 5) & 255], t = Math.floor(f), p = f - t, x = s.x + (RT[(t * 11 + no + i) & 255] - 0.5) * 0.85 * MX * uz + Math.sin(p * 5 + i) * 4, y = s.y - p * s.h * 1.25, r = (0.045 + 0.03 * RT[(t * 5 + i) & 255]) * uz * Math.sin(p * Math.PI) * (0.6 + 0.6 * yk);
      g.tur(KAB.LEKE, 2, 0, 0); Q[0] = 0.55 * a; g.renkQ(0xffa23c); Q[0] = x; Q[1] = y; Q[2] = r * 3.2; Q[3] = 0; Q[4] = r * 4.4; g._elipsQ();
      g.tur(KAB.LEKE, 2, 0, 0.6); Q[0] = a; g.renkQ(0xfff0c4); Q[0] = x; Q[1] = y; Q[2] = r; Q[3] = 0; Q[4] = r * 1.4; g._elipsQ();
    }
  }

  _izler(dt) {
    const g = this.yer, K = this.sayfa.k, v = this.scene.cameras.main.worldView, L = this.iz, gece = 0.35 * cl((g.gun[1] - 0.55) * 5);      // gece örtüsü közü söndürmesin
    if (!L.count) return;
    for (let i = 0; i < L.cap; i++) {
      const m = L.items[i]; if (!m.live) continue;
      m.t += dt; const s = m.sahip;
      if (m.son < 0 && !(s.live && (m.pence ? s.cseri === m.seri && s.u.cry && Math.abs(s.x - m.x) < 0.8 * MX && Math.abs(s.y - m.y) < 1.0 * MY : s.seri === m.seri))) m.son = 0;      // sahibi üstünden çekilince iz hemen söner
      const sure = m.pence ? 0.38 : 1.6; if (m.son >= 0) { m.son += dt; if (m.son > sure) { L.drop(m); continue; } }
      if (m.x < v.x - 120 || m.x > v.right + 120 || m.y < v.y - 90 || m.y > v.bottom + 90 || this.zoom < 0.16) continue;
      const q = m.son < 0 ? 0 : m.son / sure, gir = Math.min(1, m.t / 0.09), r = m.r * (0.72 + 0.28 * gir);
      if (m.pence) g.ek().tur(KAB.ESYA, (1.15 + 0.25 * Math.sin(this.now * 5 + i) + 0.55 * Math.exp(-s.cryT * 2.2) + gece) * (1 - q) * (1 - q)).renk(0xb09a86, gir * (1 - q)).yerde(m.no ? K.pence1 : K.pence0, m.x, m.y, r, m.yon);
      else g.ek().tur(KAB.ESYA).renk(0xc8b096, gir * (1 - q * q)).yerde(m.no ? K.ezik1 : K.ezik0, m.x, m.y, r, m.yon);
    }
  }

  /** Kıvılcım, kesek, toz, seken ok. Zamanları çizilmese de ilerler */
  _parcaciklar(dt, ciz) {
    const g = this.on, K = this.sayfa.k, W = this.scene._fxKit, F = W?.yetenek, kl = F?.doku?.hazir ? F.doku.klip.toz_puf : null, uz = Math.min(1.5, this.uz);
    if (this.kes.count) for (let i = 0; i < this.kes.cap; i++) {
      const p = this.kes.items[i]; if (!p.live) continue;
      p.t += dt; if (p.t > p.dur) { this.kes.drop(p); continue; }
      p.vz -= 13 * dt; p.x += p.vx * dt * MX; p.y += p.vy * dt * MY; p.z += p.vz * dt; if (p.z < 0) { p.z = 0; p.vz *= -0.25; p.vx *= 0.4; p.vy *= 0.4; }
      if (!ciz) continue;
      const a = Math.min(1, (p.dur - p.t) / 0.15); if (p.z > 0.05) { const yer = this.yer; yer.ek().tur(KAB.LEKE, 0, 0, 0.2); Q[0] = 0.3 * a; yer.renkQ(0); Q[0] = p.x + p.z * GOLGE_X * MX; Q[1] = p.y + p.z * GOLGE_Y * MY; Q[2] = 0.09 * p.r; Q[3] = 0; Q[4] = 0.06 * p.r; yer._elipsQ(); }
      g.ek().tur(KAB.ESYA); Q[0] = a; g.renkQ(0xb8a088); Q[0] = p.x; Q[1] = p.y - p.z * MY; Q[2] = p.r * uz; Q[3] = 1; g._dikQ(K.kesek, p.f, false);
    }
    if (this.kiv.count) for (let i = 0; i < this.kiv.cap; i++) {
      const p = this.kiv.items[i]; if (!p.live) continue;
      p.t += dt; if (p.t > p.dur) { this.kiv.drop(p); continue; }
      p.vz -= 11 * dt; p.x += p.vx * dt * MX; p.y += p.vy * dt * MY; p.z += p.vz * dt; if (p.z < 0) { p.z = 0; p.vz *= -0.4; }
      if (!ciz) continue;
      const q = 1 - p.t / p.dur, x = p.x, y = p.y - p.z * MY, k = 0.022, vx = p.vx * MX * k, vy = (p.vy - p.vz) * MY * k;
      Q[0] = x; Q[1] = y; Q[2] = x - vx; Q[3] = y - vy; Q[4] = p.r * MX * uz * 2.2 * q; Q[5] = 0.75 * q; this._cubuk(g, 0xff8a2c); Q[0] = x; Q[1] = y; Q[2] = x - vx * 0.8; Q[3] = y - vy * 0.8; Q[4] = p.r * MX * uz * q; Q[5] = q; this._cubuk(g, 0xfff2cc);
    }
    if (this.toz.count) for (let i = 0; i < this.toz.cap; i++) {
      const p = this.toz.items[i]; if (!p.live) continue;
      p.t += dt; if (p.t > p.dur) { this.toz.drop(p); continue; }
      if (!ciz || !kl) continue;
      const q = p.t / p.dur; F.ust.renk(BEYAZ, p.a * Math.min(1, q * 8) * (1 - q)).ayar(FX.TOZ, 0, 0.08 + 0.3 * q * q).klip(kl, q * (kl.n - 1), p.x, p.y, p.r * uz, 0.8, p.ay);
    }
    if (this.sek.count) for (let i = 0; i < this.sek.cap; i++) {
      const p = this.sek.items[i]; if (!p.live) continue;
      p.t += dt; if (p.t > 1.1) { this.sek.drop(p); continue; }
      if (p.z > 0 || p.vz > 0) { p.vz -= 13 * dt; p.x += p.vx * dt * MX; p.y += p.vy * dt * MY; p.z += p.vz * dt; p.a += p.va * dt; } else p.z = 0;
      if (ciz) W.g.fillStyle(BEYAZ, cl((1.1 - p.t) / 0.25)).sprite('arrow', p.x, p.y - p.z * MY, p.a, 30 * uz);
    }
  }

  /** İki nokta arasında ucu incelen ışık çizgisi. Q: x0, y0, x1, y1, yarı en, saydamlık */
  _cubuk(g, renk) {
    const w = Q[4]; let x0 = Q[0], y0 = Q[1], x1 = Q[2], y1 = Q[3], dx = x1 - x0, dy = y1 - y0; const l = Math.sqrt(dx * dx + dy * dy) || 1; dx *= w / l; dy *= w / l; x0 -= dx; y0 -= dy; x1 += dx; y1 += dy;
    g.ek().tur(KAB.LEKE, 2, 0, 0.3)._eks(1, 0, false); Q[0] = Q[5]; g.renkQ(renk);
    Q[0] = x0 - dy; Q[1] = y0 + dx; Q[2] = x1 - dy; Q[3] = y1 + dx; Q[4] = x1 + dy; Q[5] = y1 - dx; Q[6] = x0 + dy; Q[7] = y0 - dx; Q[8] = Q[9] = -1; Q[10] = Q[11] = 1; g._dortQ();
  }
}
