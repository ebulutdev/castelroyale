// Komutan gözünde gelişen bölgenin küçük canlıları: kelebek (kademe 4+, ilkbahar ve yaz) ve güvercin sürüsü (kademe 5; yaklaşınca havalanır).
// Kurallar ve sürünün yeri kuşbakışıyla ortaktır (../scene/canli.js). Hepsi tek örnekli ağdır (en çok bir çizim çağrısı); gösterilecek canlı yoksa hiç çizilmez.
// Savaşta, yağmurda, kışın ve gece yoktur; en düşük kademede (eco) kapalıdır.
import * as THREE from '../../vendor/three.module.js';
import { fp } from './state.js';
import { LX, LY, grid2x, grid2z } from './coords.js';
import { clamp, hypot, hash } from './mathpool.js';
import { rainAt } from '../weather.js';
import { cevre } from './yerlesim.js';
import { imar, suruler } from '../scene/canli.js';

const KELEBEK = 9, KUS = 7, SURU = 2, N = KELEBEK + KUS * SURU;
const RENK = [0xfff3d0, 0xf0c542, 0xe07f2c, 0xf1e2b6], CICEK = /^(p_(cicek|gul|cali|asma|fidan)|y_ot)/;

let mesh = null, hal = null, kelebek = [], suru = [], yerler = [], liste = -1, secAn = 0, bakAn = 0;
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), S = new THREE.Vector3();

/** Tek geometride iki canlı; aTur başkasını çizerken o canlının köşeleri tek noktaya iner. aKanat: menteşenin yarı eni (kanat değilse -1). Burun -z yönündedir */
function geometri() {
  const poz = [], renk = [], tur = [], kanat = [], c = new THREE.Color();
  const uc = (t, k, r, ...p) => { c.set(r); for (const q of p) { poz.push(...q); renk.push(c.r, c.g, c.b); tur.push(t); kanat.push(k); } };
  const dort = (t, k, r, a, b, d, e) => { uc(t, k, r, a, b, d); uc(t, k, r, a, d, e); };
  // Gövde: halkalar z boyunca [z, y, yarıçap]
  const boru = (t, renkler, H, yan) => {
    for (let i = 0; i + 1 < H.length; i++) for (let j = 0; j < yan; j++) {
      const n = (h, m) => { const a = m / yan * Math.PI * 2; return [Math.cos(a) * h[2], h[1] + Math.sin(a) * h[2] * 0.92, h[0]]; };
      dort(t, -1, renkler[i], n(H[i], j), n(H[i], j + 1), n(H[i + 1], j + 1), n(H[i + 1], j));
    }
  };
  for (const s of [-1, 1]) {          // kelebek: ön ve arka kanat, koyu uç
    const x = (v) => v * s;
    dort(0, 0.003, '#ffffff', [x(0.003), 0, -0.012], [x(0.040), 0, -0.036], [x(0.052), 0, -0.018], [x(0.034), 0, 0.004]);
    uc(0, 0.003, '#5a4636', [x(0.040), 0, -0.036], [x(0.060), 0, -0.030], [x(0.052), 0, -0.018]);
    dort(0, 0.003, '#efe9dc', [x(0.003), 0, -0.004], [x(0.034), 0, 0.004], [x(0.036), 0, 0.024], [x(0.012), 0, 0.030]);
  }
  boru(0, ['#3a2f28', '#3a2f28'], [[-0.022, 0, 0.0015], [-0.006, 0, 0.0035], [0.026, 0, 0.001]], 4);
  // Güvercin: gaga, baş, parıltılı boyun, gövde, kuyruk
  boru(1, ['#c9b79a', '#69747e', '#5f7a70', '#8b959f', '#98a2ab', '#8b959f'],
    [[-0.178, 0.077, 0.002], [-0.158, 0.080, 0.013], [-0.132, 0.080, 0.021], [-0.100, 0.052, 0.031], [-0.045, 0.012, 0.050], [0.030, 0.004, 0.046], [0.092, 0.010, 0.014]], 7);
  dort(1, -1, '#59626b', [-0.018, 0.012, 0.075], [0.018, 0.012, 0.075], [0.036, 0.010, 0.170], [-0.036, 0.010, 0.170]);
  for (const s of [-1, 1]) {
    const x = (v) => v * s;
    dort(1, 0.036, '#7f8a94', [x(0.036), 0.026, -0.066], [x(0.150), 0.026, -0.076], [x(0.150), 0.026, 0.026], [x(0.036), 0.026, 0.046]);
    dort(1, 0.036, '#555f69', [x(0.150), 0.026, -0.076], [x(0.300), 0.026, -0.020], [x(0.280), 0.026, 0.014], [x(0.150), 0.026, 0.026]);
    dort(1, 0.036, '#3b434b', [x(0.036), 0.027, 0.030], [x(0.150), 0.027, 0.012], [x(0.150), 0.027, 0.026], [x(0.036), 0.027, 0.046]);
    uc(1, -1, '#b5544a', [x(0.016), -0.034, 0.004], [x(0.020), -0.034, 0.012], [x(0.018), -0.086, 0.002]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(poz, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(renk, 3));
  g.setAttribute('aTur', new THREE.Float32BufferAttribute(tur, 1));
  g.setAttribute('aKanat', new THREE.Float32BufferAttribute(kanat, 1));
  g.computeVertexNormals();
  return g;
}

/** Kanat menteşesinde döner: iHal.y açı, iHal.z açıklık (0: gövdeye toplanmış) */
function malzeme() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aTur, aKanat; attribute vec3 iHal;')
      .replace('#include <begin_vertex>', /* glsl */`
      vec3 transformed = position;
      if (aTur != iHal.x) transformed = vec3(0.0);
      else if (aKanat >= 0.0) {
        float yan = sign(position.x), d = max(abs(position.x) - aKanat, 0.0) * mix(0.34, 1.0, iHal.z);
        transformed.x = yan * (aKanat + d * cos(iHal.y)); transformed.y += d * sin(iHal.y);
        transformed.z += (1.0 - iHal.z) * d * 0.9;
      }`);
  };
  m.customProgramCacheKey = () => 'fpCanli';
  return m;
}

/** (x, z) çevresinde r metre içinde yürüyen (savas: yalnız dövüşen) asker ya da komutan var mı */
function yakin(st, x, z, r, savas) {
  if (!savas && hypot(fp.p.x - x, fp.p.z - z) < r) return true;
  const U = st?.units || [];
  for (let i = 0; i < U.length; i++) {
    const u = U[i], dx = u.x / LX - x, dz = u.y / LY - z;
    if (dx * dx + dz * dz > r * r || u.id === fp.heroId) continue;
    if (u.s === 'attack' || u.s === 'hurt' || (!savas && (u.s === 'walk' || u.s === 'run'))) return true;
  }
  return false;
}

function yerlestir(ctx) {
  const L = suruler(ctx.store.structures || [], (gx, gy) => ctx.ground.blocked(grid2x(gx, gy), grid2z(gx, gy)));
  yerler = L.map((q) => ({ zone: q.zone, x: grid2x(q.gx, q.gy), z: grid2z(q.gx, q.gy) }));
  for (const f of suru) {
    const q = yerler.find((e) => e.zone === f.zone);
    if (!q) f.zone = -1;
    else if (q.x !== f.x || q.z !== f.z) { f.x = q.x; f.z = q.z; f.ucAn = fp.now; }          // yerine yapı kuruldu: havalanıp yenisine konar
  }
}

function cicekSec(ctx) {
  const L = cevre(ctx, ctx.state)?.liste;
  for (const k of kelebek) if (k.var > 0 && yakin(ctx.state, k.x, k.z, 11, true)) k.son = 0;          // yanında dövüş başladı
  if (!L?.length) return;
  for (const k of kelebek) {
    if (k.var > 0 || fp.now < k.son) continue;
    let sec = null, say = 0;
    for (let i = 0; i < L.length; i++) {
      const e = L[i], d = hypot(e.x - fp.p.x, e.z - fp.p.z);
      if (d > 20 || d < 1.5 || !CICEK.test(e.ad) || imar.oku(e.x, e.z) < 0.42) continue;
      if (Math.random() * ++say < 1) sec = e;
    }
    if (!sec) return;
    if (yakin(ctx.state, sec.x, sec.z, 11, true)) continue;
    k.x = sec.x; k.z = sec.z; k.y = ctx.ground.height(sec.x, sec.z); k.son = fp.now + 9000 + Math.random() * 9000; k.faz = Math.random() * 60;
  }
}

let n = 0;
/** Sıradaki örneği yazar */
function koy(x, y, z, yon, egim, boy, tur, aci, acik) {
  M.compose(P.set(x, y, z), Q.setFromEuler(E.set(egim, yon, 0)), S.set(boy, boy, boy));
  mesh.setMatrixAt(n, M); hal.setXYZ(n, tur, aci, acik); n++;
}

function kuslar(ctx, f, acik) {
  const t = fp.now * 0.001, ucar = !acik || fp.now - f.urkAn < 6000 || fp.now - f.ucAn < 5000;
  f.hava = clamp(f.hava + (ucar ? fp.dt / 1.1 : -fp.dt / 2.6), 0, 1);
  f.var = clamp(f.var + (acik ? fp.dt * 0.8 : f.hava > 0.8 ? -fp.dt * 0.4 : 0), 0, 1);
  if (f.var <= 0) return;
  for (let i = 0; i < KUS; i++) {
    const k = f.kus[i], q = clamp(f.hava * 1.35 - i * 0.05, 0, 1), e = q * q * (3 - 2 * q);
    let gaga = 0, adim = 0;
    if (e === 0) {
      if (fp.now > k.yurAn) { k.yurAn = fp.now + 1800 + Math.random() * 5200; if (Math.random() < 0.6) { k.hx = (Math.random() - 0.5) * 3; k.hz = (Math.random() - 0.5) * 2.6; } }
      const dx = k.hx - k.gx, dz = k.hz - k.gz, d = hypot(dx, dz);
      if (d > 0.03) { const a = Math.min(1, 0.36 * fp.dt / d); k.gx += dx * a; k.gz += dz * a; k.yon = Math.atan2(-dx, -dz); adim = Math.abs(Math.sin(t * 9 + k.faz)) * 0.012; }
      else if (Math.sin(t * 0.7 + k.faz * 3) > -0.2) gaga = -0.75 * Math.max(0, Math.sin(t * 5.2 + k.faz));
      k.y = NaN;
    }
    const a = t * (0.85 + 0.06 * i) + k.faz, r = 3.1 + 0.45 * (i % 3), yx = f.x + k.gx, yz = f.z + k.gz;
    const x = yx + (f.x + Math.cos(a) * r - yx) * e, z = yz + (f.z + Math.sin(a) * r - yz) * e;
    const yer = ctx.ground.height(x, z);
    k.y = Number.isNaN(k.y) ? yer : k.y + (yer - k.y) * Math.min(1, fp.dt * 2);          // havadayken arazinin girintisini birebir izlemez
    const y = (e === 0 ? yer : Math.max(yer, k.y)) + 0.11 + adim + e * (3.6 + 0.8 * Math.sin(a * 0.7 + i));
    let egim = gaga, yon = k.yon;
    if (e > 0) {
      const dx = x - k.px, dz = z - k.pz;
      if (dx * dx + dz * dz > 1e-6) yon = k.yon = Math.atan2(-dx, -dz);
      egim = f.hava < 1 && ucar ? 0.5 * (1 - e) : 0;
    }
    k.px = x; k.pz = z;
    const suzul = e === 1 && Math.sin(t * 0.9 + i) > 0.55;
    koy(x, y, z, yon, egim, 0.98 * (0.6 + 0.4 * f.var) * (f.var < 0.05 ? 0 : 1), 1, e === 0 ? -1.15 : suzul ? 0.12 : Math.sin(t * 34 + k.faz) * 0.95 + 0.1, Math.min(1, e * 5));
  }
}

export default {
  name: 'canli',

  init(ctx) {
    mesh = new THREE.InstancedMesh(geometri(), malzeme(), N);
    mesh.name = 'fpCanli'; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.count = 0; mesh.visible = false;
    hal = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3);
    hal.setUsage(THREE.DynamicDrawUsage); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.geometry.setAttribute('iHal', hal);
    const c = new THREE.Color(0xffffff);
    for (let i = 0; i < N; i++) mesh.setColorAt(i, c);
    kelebek = Array.from({ length: KELEBEK }, (_, i) => ({ x: 0, y: 0, z: 0, faz: hash(i) * 50, var: 0, son: -1, renk: new THREE.Color(RENK[i % 4]), px: 0, pz: 0, yon: 0 }));
    suru = Array.from({ length: SURU }, () => ({
      zone: -1, x: 0, z: 0, hava: 1, var: 0, ucAn: -1e9, urkAn: -1e9, savasAn: -1e9,
      kus: Array.from({ length: KUS }, (_, i) => ({ gx: (hash(i * 3 + 1) - 0.5) * 2.8, gz: (hash(i * 7 + 2) - 0.5) * 2.4, hx: 0, hz: 0, faz: hash(i * 5) * 20, yon: hash(i) * 6.28, yurAn: 0, y: NaN, px: 0, pz: 0, renk: new THREE.Color().setScalar(0.82 + 0.3 * hash(i * 11)) })),
    }));
    liste = -1;
    ctx.root.add(mesh);
  },

  enter() { for (const k of kelebek) { k.var = 0; k.son = -1; } for (const f of suru) { f.zone = -1; f.var = 0; f.hava = 0; } secAn = bakAn = 0; },

  update(ctx) {
    if (!mesh) return;
    n = 0;
    const s = ctx.store, mev = s.season || 'spring', p = Number(s.seasonProgress) || 0;
    if (ctx.quality.tier !== 'eco' && ctx.state) {
      const sakin = fp.env.night < 0.3 && !(fp.env.cover > 0.05) && rainAt(mev, p) < 0.06;
      if (liste !== imar.liste) { liste = imar.liste; yerlestir(ctx); }
      const kel = sakin && (mev === 'spring' || mev === 'summer');
      if (kel && fp.now - secAn > 700) { secAn = fp.now; cicekSec(ctx); }
      const t0 = fp.now * 0.001;
      for (const k of kelebek) {
        k.var = clamp(k.var + (kel && fp.now < k.son && hypot(k.x - fp.p.x, k.z - fp.p.z) < 26 ? fp.dt : -fp.dt) * 1.4, 0, 1);
        if (k.var <= 0) continue;
        const t = t0 + k.faz, x = k.x + Math.sin(t * 0.62) * 0.68 + Math.sin(t * 1.9 + k.faz) * 0.2, z = k.z + Math.cos(t * 0.51 + k.faz) * 0.62;
        const y = k.y + 0.62 + Math.sin(t * 0.8 + k.faz) * 0.22 + Math.sin(t * 2.7) * 0.09, kon = Math.sin(t * 0.23 + k.faz) > 0.82, dx = x - k.px, dz = z - k.pz;
        if (dx * dx + dz * dz > 1e-7) k.yon = Math.atan2(-dx, -dz);
        k.px = x; k.pz = z;
        mesh.setColorAt(n, k.renk);
        koy(x, y, z, k.yon, 0.25, 1.25 * k.var, 0, kon ? 0.75 + 0.5 * Math.sin(t * 5) : 0.25 + 0.95 * Math.sin(t * 46), 1);
      }
      const kus = sakin && mev !== 'winter' && mev !== 'frost';
      if (fp.now - bakAn > 180) {
        bakAn = fp.now;
        for (const q of yerler) {
          if (hypot(q.x - fp.p.x, q.z - fp.p.z) > 60 || suru.some((f) => f.zone === q.zone)) continue;
          const f = suru.find((e) => e.zone < 0 || hypot(e.x - fp.p.x, e.z - fp.p.z) > 70);
          if (f) { f.zone = q.zone; f.x = q.x; f.z = q.z; f.hava = 0; f.var = 0; f.ucAn = f.urkAn = f.savasAn = -1e9; }
        }
        for (const f of suru) if (f.zone >= 0) { if (yakin(ctx.state, f.x, f.z, 14, true)) f.savasAn = f.urkAn = fp.now; else if (yakin(ctx.state, f.x, f.z, 4, false)) f.urkAn = fp.now; }
      }
      for (const f of suru) if (f.zone >= 0 && hypot(f.x - fp.p.x, f.z - fp.p.z) < 75) { const i0 = n; kuslar(ctx, f, kus && fp.now - f.savasAn > 9000); for (let i = i0; i < n; i++) mesh.setColorAt(i, f.kus[i - i0].renk); }
    }
    mesh.count = n; mesh.visible = n > 0;
    if (n) { mesh.instanceMatrix.needsUpdate = hal.needsUpdate = mesh.instanceColor.needsUpdate = true; }
  },

  dispose() {
    if (!mesh) return;
    mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose();
    mesh = hal = null; kelebek = []; suru = []; yerler = []; liste = -1;
  },
};
