// Simula una memoria USB: se conecta, se desconecta y se vuelve a conectar.
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os');
const { scanFolders, mergeLibrary, isAvailable } = require('../src/library');
(async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'usb-'));
  const usb = path.join(base, 'MEMORIA'); const fuera = path.join(base, 'fuera');
  fs.cpSync(process.argv[2] || '/tmp/nexo-fx', usb, { recursive: true });
  const folders = [usb];
  // 1. memoria conectada
  let lib = mergeLibrary([], await scanFolders(folders));
  const n = lib.length; assert.ok(n === 12);
  lib[0].favorite = true; lib[0].playTime = 3600;
  const fav = lib[0].id;
  // 2. desconectada
  fs.renameSync(usb, fuera);
  lib = mergeLibrary(lib, await scanFolders(folders.filter(isAvailable)), folders.filter(f => !isAvailable(f)));
  assert.strictEqual(lib.length, n, 'los juegos deben seguir en la biblioteca');
  assert.ok(lib.every(g => g.offline), 'todos deben estar marcados como desconectados');
  assert.ok(lib.find(g => g.id === fav).favorite);
  // 3. conectada otra vez
  fs.renameSync(fuera, usb);
  lib = mergeLibrary(lib, await scanFolders(folders.filter(isAvailable)), []);
  assert.strictEqual(lib.length, n);
  assert.ok(lib.every(g => !g.offline));
  const g = lib.find(x => x.id === fav); assert.ok(g.favorite && g.playTime === 3600, 'conserva favorito y horas');
  console.log('✓ memoria USB: desconectar y reconectar conserva la biblioteca');
})().catch(e => { console.error('✗', e.message); process.exit(1); });
