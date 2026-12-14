// Tek komutla mobil test başlatıcı:
//   1) 3000 portunda oyun sunucusu kapalıysa otomatik açar (açıksa dokunmaz).
//   2) PC'nin yerel Wi-Fi IP'sini otomatik algılayıp EXPO_PUBLIC_GAME_URL olarak Expo'ya geçirir.
//   3) mobile/ altında Expo Metro'yu başlatıp telefonda Expo Go ile tarayabileceğin QR kodunu gösterir.
const { spawn } = require('child_process');
const net = require('net');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const MOBILE = path.join(ROOT, 'mobile');
const PORT = Number(process.env.PORT || 3000);
const USE_TUNNEL = process.argv.includes('--tunnel');

function detectLanIp() {
  const nets = os.networkInterfaces();
  const candidates = [];
  for (const [name, list] of Object.entries(nets)) {
    for (const ni of list || []) {
      if (ni.family !== 'IPv4' || ni.internal) continue;
      // Gerçek Wi-Fi/Ethernet adaptörlerini sanal adaptörlerden (vEthernet/WSL/VirtualBox) öne al
      const score = /wi-?fi|wlan|ethernet/i.test(name) && !/vethernet|virtual|wsl|hyper-v/i.test(name) ? 0 : 1;
      candidates.push({ ip: ni.address, score });
    }
  }
  candidates.sort((a, b) => a.score - b.score);
  return candidates[0]?.ip || '127.0.0.1';
}

function isPortOpen(port) {
  return new Promise((resolve) => {
    const s = net.createConnection({ host: '127.0.0.1', port });
    s.once('connect', () => {
      s.destroy();
      resolve(true);
    });
    s.once('error', () => resolve(false));
  });
}

(async () => {
  const lanIp = detectLanIp();
  const gameUrl = process.env.EXPO_PUBLIC_GAME_URL || `http://${lanIp}:${PORT}`;
  const alreadyUp = await isPortOpen(PORT);
  let serverProc = null;

  if (alreadyUp) {
    console.log(`[Kule İttifakı] Oyun sunucusu zaten ${PORT} portunda çalışıyor → ${gameUrl}`);
  } else {
    console.log(`[Kule İttifakı] Oyun sunucusu başlatılıyor → ${gameUrl}`);
    serverProc = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
      cwd: ROOT,
      stdio: 'inherit',
      env: { ...process.env, PORT: String(PORT) },
    });
  }

  console.log(`[Expo] Mobil test QR kodu hazırlanıyor (EXPO_PUBLIC_GAME_URL=${gameUrl})...`);
  const expoCli = require.resolve('expo/bin/cli', { paths: [MOBILE] });
  const args = [expoCli, 'start'];
  if (USE_TUNNEL) args.push('--tunnel');
  const expoProc = spawn(process.execPath, args, {
    cwd: MOBILE,
    stdio: 'inherit',
    env: {
      ...process.env,
      EXPO_PUBLIC_GAME_URL: gameUrl,
    },
  });

  const cleanup = () => {
    if (serverProc && !serverProc.killed) serverProc.kill();
    if (expoProc && !expoProc.killed) expoProc.kill();
    process.exit(0);
  };
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
  expoProc.on('exit', (code) => {
    if (serverProc && !serverProc.killed) serverProc.kill();
    process.exit(code ?? 0);
  });
})();
