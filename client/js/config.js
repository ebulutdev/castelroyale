// Oyun sunucusunun adresi.
// Tarayıcıda sunucu sayfayı kendisi sunduğu için aynı origin kullanılır.
// Mobil uygulamada (Capacitor) sayfa cihazdan yüklenir; o zaman buraya
// sunucunun gerçek adresini yaz (ör. 'http://192.168.1.20:3000' veya canlı sunucu).
const MOBILE_SERVER = 'http://192.168.1.20:3000';

const servedByGameServer = /^https?:$/.test(location.protocol) && location.port !== '';
export const SERVER_URL = window.GAME_SERVER || (servedByGameServer ? location.origin : MOBILE_SERVER);
