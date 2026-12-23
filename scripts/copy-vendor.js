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
  // Komutan gözü (birinci şahıs) sahnesi: yalnız göze basınca indirilir
  ['node_modules/three/build/three.module.js', 'three.module.js'],
  ['node_modules/three/build/three.core.js', 'three.core.js'],
];

for (const [src, dst] of files) {
  fs.copyFileSync(path.join(root, src), path.join(out, dst));
  console.log('vendor:', dst);
}
