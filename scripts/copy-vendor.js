// İstemcinin kendi başına (Capacitor içinde de) çalışabilmesi için
// kütüphaneleri client/vendor klasörüne kopyalar.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'client', 'vendor');
fs.mkdirSync(out, { recursive: true });

const files = [
  ['node_modules/phaser/dist/phaser.min.js', 'phaser.min.js'],
  ['node_modules/socket.io/client-dist/socket.io.min.js', 'socket.io.min.js'],
];

for (const [src, dst] of files) {
  fs.copyFileSync(path.join(root, src), path.join(out, dst));
  console.log('vendor:', dst);
}
