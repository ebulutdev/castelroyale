// Komutan gözü: bütün parçaların paylaştığı TEK durum nesnesi ve olay hattı (bkz. SOZLESME.md).
// Kural: bu nesneler bir kez kurulur, her karede yalnız alanları değişir (karede yeni nesne yok).

export const MODE = { RTS: 'RTS_MODE', ENTERING: 'ENTERING_FPS', FPS: 'COMMANDER_FPS_MODE' };

export const fp = {
  mode: MODE.RTS,
  modeAt: 0,            // performance.now(): bu moda geçiş anı
  heroId: null,         // yönetilen komutanın birim kimliği
  cfg: null,            // sunucudan gelen denge değerleri (config.heroControl)

  // Kare saati (gerçek zaman). Oyun saatine (store.elapsed) kimse dokunmaz.
  now: 0, dt: 0,        // dt: saniye, en çok 0.05
  frame: 0,

  // Oyuncu: tahmin edilen konum (metre). Yazan: motion.js; yaw/pitch: input.js
  p: {
    x: 0, y: 0, z: 0, vx: 0, vz: 0,
    speed: 0,           // yatay hız, m/sn
    yaw: 0, pitch: 0,   // radyan; yaw 0 = -Z, + sola; pitch + yukarı
    eye: 1.5,           // yerden göz yüksekliği
    run: false,         // gerçekten koşuyor (tuş basılı + dayanıklılık var + ilerliyor)
    stamina: 100, staminaMax: 100,
    hp: 1, maxHp: 1, dead: false,
  },

  // Girdi. Yazan: input.js
  in: {
    active: false,      // fare kilitli ve oyun girdisi açık
    tactical: false,    // Tab ile açılan imleçli ordu komuta modu (WASD yürüyüş sürer, tıklanabilir butonlar aktif)
    fwd: 0, right: 0,   // -1..1
    run: false,
    attack: false, attackEdge: false,   // sol tık basılı / bu karede basıldı
    block: false, blockEdge: false,     // sağ tık
    skill: '',          // bu karede basılan yetenek: 'warcry' | 'shieldwall' | 'quake' | 'rally' | 'breach' | ''
    orderEdge: '',      // bu karede basılan ordu emri: 'follow' | 'behind' | 'flank' | 'surround' | 'charge' | 'hold' | 'retreat' | 'reform' | ''
    filterCycleEdge: false,             // bu karede T'ye basıldı: emri alacak sınıf değişir
    yawRate: 0, pitchRate: 0,           // rad/sn, silah salınımı için
  },

  // Ordu komutası durumu. Yazan: hud.js
  army: {
    filter: 'all',      // 'all' | 'infantry' | 'archer' | 'cavalry'
    lastOrder: '',      // son başarılı emir
    lastAt: 0,          // performance.now()
    total: 0,
    infantry: 0,
    archer: 0,
    cavalry: 0,
    nearby: 0,          // komutanın 18 m yakınındaki dost asker sayısı
  },

  // Savaş. Yazan: combat.js
  c: {
    swing: 0,           // 0 yok, 1..3 kombo vuruşu, 4 ağır saldırı
    swingAt: 0, swingDur: 0, swingHitAt: 0,  // performance.now() ms
    block: false, blockAt: 0, parryAt: 0,
    staggerUntil: 0,
    readyAt: 0,         // sonraki saldırı en erken (ms)
    cdWarcry: 0, cdBreach: 0,   // eski adlar. Kalan bekleme (sn): fp.c.cd[kimlik], skills.js yüklenince kurulur
  },

  // Kamera katkıları. Yazan: juice.js (viewmodel yalnız bobX/bobY/bobRoll). Okuyan: camera.js
  cam: {
    fovAdd: 0, shakeX: 0, shakeY: 0, shakeZ: 0, shakeRoll: 0,
    kickPitch: 0, kickYaw: 0, bobX: 0, bobY: 0, bobRoll: 0,
  },
  hitStop: 0,           // sn; YALNIZ viewmodel.js animasyonunu tutar, başka hiçbir şeyi durdurmaz

  // Ortam. Yazan: sky.js
  env: { season: 'spring', night: 0, snow: 0, rain: 0, wind: 0.3, storm: 0, cover: 0 },   // storm: tipi, cover: birikmiş kar (0..1)
};

const subs = new Map();

/** Olaya abone ol; aboneliği bırakan işlevi döner. */
export function on(type, fn) {
  let l = subs.get(type);
  if (!l) subs.set(type, (l = []));
  l.push(fn);
  // Liste yerinde kısaltılmaz: olay sürerken ayrılan abone, sıradakinin atlanmasına yol açardı
  return () => subs.set(type, subs.get(type).filter((f) => f !== fn));
}

export function emit(type, a, b) {
  const l = subs.get(type);
  if (l) for (let i = 0; i < l.length; i++) l[i](a, b);
}

/** Sızıntı denetimi için: kayıtlı abone sayısı */
export const subCount = () => { let n = 0; for (const l of subs.values()) n += l.length; return n; };
