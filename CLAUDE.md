# Çalışma kuralları

## Testler
- Testler yalnızca `npm test` ya da `node --test server/test/*.test.js` ile çalıştırılır. Yol verilmeden `node --test` çalıştırılmaz: bütün klasörleri tarar.
- `art/_tmp/` gibi geçici klasörler taranmaz ve oradaki testler çalıştırılmaz.
- Yeni ya da hata verebilecek bir betik önce tek örnekte denenir, sonra paralel kopyalarla başlatılır.

## Arama ve okuma
- 3'ten fazla dosyayı kapsayan aramalar ve log incelemeleri alt ajanla yapılır; ana oturuma yalnızca kısa bulgu özeti döner.
- Büyük dosyalar baştan sona okunmaz; yalnızca ilgili satır aralığı (`offset`/`limit`) okunur.

## Tarayıcı
- DOM ya da konsol kontrolü yetiyorsa ekran görüntüsü alınmaz.
- Görüntü şartsa tam ekran yerine yalnızca ilgili bölge, küçük boyutta çekilir.
