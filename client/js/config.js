// Oyun sunucusunun adresi.
// Tarayıcıda veya Expo WebView'da sunucu sayfayı kendisi sunduğu için aynı origin kullanılır.
// Yedek adres (yerel Wi-Fi üzerinden mobil test):
const MOBILE_SERVER = 'http://192.168.1.47:3000';

const servedByGameServer = /^https?:$/.test(location.protocol) && location.port !== '';
export const SERVER_URL = window.GAME_SERVER || (servedByGameServer ? location.origin : MOBILE_SERVER);
