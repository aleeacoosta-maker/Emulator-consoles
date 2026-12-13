// Pruebas del instalador automático que no necesitan internet ni emuladores.
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os');
const { spawnSync } = require('child_process');
const { writeTestContent } = require('../src/testcontent');
const { identifyFile } = require('../src/detect');
const { platform, extract, checkCore, checkLaunch, checkEmu, installEmulator, isOffline, Pending, CORES } = require('../src/installer');
const { SYSTEMS } = require('../src/systems');

const ok = m => console.log('✓ ' + m);
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-inst-'));

  // 1. Programas de prueba: uno por consola y Nexo los reconoce como de esa consola
  const files = writeTestContent(path.join(tmp, 'pruebas'));
  for (const sys of ['nes', 'snes', 'gb', 'gba', 'md', 'n64']) {
    const r = await identifyFile(files[sys]);
    assert.strictEqual(r && r.system, sys, `${path.basename(files[sys])} debe detectarse como ${sys}`);
  }
  assert.ok(fs.readFileSync(files.ps1).subarray(0, 8).toString() === 'PS-X EXE');
  assert.ok(fs.readFileSync(files.ps2).readUInt32BE(0) === 0x7F454C46);
  assert.strictEqual(fs.statSync(files.gc).size, 0x120);
  ok('programas de prueba generados y reconocidos');

  // 2. Cada núcleo que instala Nexo es el que usa su consola
  for (const c of CORES) {
    const s = SYSTEMS[c.system];
    assert.ok(s.core === c.core + '_libretro' || s.alt?.core === c.core + '_libretro', `${c.core} no corresponde a ${c.system}`);
  }
  ok('los 8 núcleos coinciden con las consolas');

  // 3. Plataforma
  const p = platform();
  if (process.platform === 'darwin') assert.ok(['mac-arm', 'mac-intel'].includes(p));
  ok(`plataforma detectada: ${p}`);

  // 4. Descomprimir con el 7-Zip que va dentro de Nexo (zip y 7z)
  if (process.platform === 'darwin') {
    const src = path.join(tmp, 'src'); fs.mkdirSync(path.join(src, 'Prueba.app/Contents/MacOS'), { recursive: true });
    fs.writeFileSync(path.join(src, 'Prueba.app/Contents/MacOS/Prueba'), '#!/bin/sh\necho hola\n', { mode: 0o755 });
    const z7 = path.join(__dirname, '..', 'vendor/7zip/mac/7zz');
    assert.strictEqual(spawnSync(z7, ['a', '-y', path.join(tmp, 'a.7z'), 'Prueba.app'], { cwd: src }).status, 0);
    await extract(path.join(tmp, 'a.7z'), path.join(tmp, 'x7'));
    assert.strictEqual(fs.statSync(path.join(tmp, 'x7/Prueba.app/Contents/MacOS/Prueba')).mode & 0o111, 0o111, 'conserva el permiso de ejecución');
    assert.strictEqual(spawnSync('/usr/bin/ditto', ['-c', '-k', '--keepParent', path.join(src, 'Prueba.app'), path.join(tmp, 'a.zip')]).status, 0);
    await extract(path.join(tmp, 'a.zip'), path.join(tmp, 'xz'));
    assert.ok(fs.existsSync(path.join(tmp, 'xz/Prueba.app/Contents/MacOS/Prueba')));
    await assert.rejects(extract(path.join(tmp, 'pruebas/prueba.nes') + '.7z', path.join(tmp, 'nada')), 'un archivo que no existe debe dar error');
    ok('descomprime .7z y .zip conservando las apps');
  }

  // 5. Las comprobaciones detectan lo que falla
  let r = await checkLaunch(path.join(tmp, 'no-existe'), []);
  assert.ok(!r.ok && /No está instalado/.test(r.detail));
  const fail = path.join(tmp, 'falla.sh'); fs.writeFileSync(fail, '#!/bin/sh\necho "algo salió mal" >&2\nexit 3\n', { mode: 0o755 });
  r = await checkLaunch(fail, [], { expect: /Version/ });
  assert.ok(!r.ok && /error 3/.test(r.detail), 'un programa que falla no puede darse por bueno');
  const good = path.join(tmp, 'bien.sh'); fs.writeFileSync(good, '#!/bin/sh\necho "Emulador Version 1.2"\nexit 1\n', { mode: 0o755 });
  r = await checkLaunch(good, [], { expect: /Version \d/ });
  assert.ok(r.ok && /Emulador Version 1.2/.test(r.detail), 'si dice su versión, funciona aunque salga con código 1');
  const quick = path.join(tmp, 'cierra.sh'); fs.writeFileSync(quick, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  r = await checkLaunch(quick, [], { mustStay: true, ms: 3000 });
  assert.ok(!r.ok, 'si debía quedarse abierto y se cierra enseguida, falla');
  const stays = path.join(tmp, 'sigue.sh'); fs.writeFileSync(stays, '#!/bin/sh\nexec sleep 30\n', { mode: 0o755 });
  const t0 = Date.now(); r = await checkLaunch(stays, [], { mustStay: true, ms: 1500 });
  assert.ok(r.ok && Date.now() - t0 < 6000, 'si sigue abierto vale, y se cierra al acabar');
  // Programa con ventana que no escribe su versión (pasa con algunos en Windows): vale si se abre y se queda abierto
  const gui = path.join(tmp, 'gui.sh'); fs.writeFileSync(gui, '#!/bin/sh\n[ -n "$1" ] && exit 1\nexec sleep 30\n', { mode: 0o755 });
  r = await checkEmu(gui, 'duckstation');
  assert.ok(r.ok, 'si no dice su versión pero se queda abierto, funciona');
  const guiBad = path.join(tmp, 'guimal.sh'); fs.writeFileSync(guiBad, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  r = await checkEmu(guiBad, 'duckstation');
  assert.ok(!r.ok, 'si no dice su versión y además se cierra, falla');
  r = await checkCore(path.join(tmp, 'RetroArch'), 'nucleo_inventado', files.nes, { tmp });
  assert.ok(!r.ok && /Falta el núcleo/.test(r.detail));
  ok('las comprobaciones detectan programas que faltan, fallan o se cierran');

  // 6. Sin internet: instala lo que viene dentro de Nexo, le quita la cuarentena y deja pendiente lo demás
  if (process.platform === 'darwin') {
    process.env.NEXO_SIN_INTERNET = '1';
    const pk = path.join(tmp, 'paquete'); fs.mkdirSync(pk);
    const bin = path.join(tmp, 'pk-src', 'PPSSPPSDL.app/Contents/MacOS'); fs.mkdirSync(bin, { recursive: true });
    fs.writeFileSync(path.join(bin, 'PPSSPPSDL'), '#!/bin/sh\necho v9.9\n', { mode: 0o755 });
    spawnSync('/usr/bin/ditto', ['-c', '-k', '--keepParent', path.join(tmp, 'pk-src', 'PPSSPPSDL.app'), path.join(pk, 'ppsspp.zip')]);
    spawnSync('/usr/bin/xattr', ['-w', 'com.apple.quarantine', '0083;00000000;Safari;', path.join(pk, 'ppsspp.zip')]); // como si viniera de internet
    fs.writeFileSync(path.join(pk, 'manifest.json'), JSON.stringify({ platform: p, emulators: { ppsspp: { file: 'ppsspp.zip', version: '9.9' } }, cores: {} }));
    process.env.NEXO_PAQUETE = pk;
    const ctx = { root: path.join(tmp, 'emus'), downloads: path.join(tmp, 'emus/_d'), tmp: path.join(tmp, 'emus/_c') };
    fs.mkdirSync(ctx.downloads, { recursive: true });
    const inst = await installEmulator('ppsspp', p, ctx, () => {});
    assert.ok(inst.bundled && inst.version === '9.9' && fs.existsSync(inst.path), 'se instala desde el paquete');
    assert.ok(!/quarantine/.test(spawnSync('/usr/bin/xattr', ['-r', path.join(ctx.root, 'ppsspp')]).stdout.toString()), 'lo instalado no queda en cuarentena');
    assert.ok(fs.existsSync(path.join(pk, 'ppsspp.zip')), 'no borra el archivo que va dentro de Nexo');
    await assert.rejects(installEmulator('duckstation', p, ctx, () => {}), e => e instanceof Pending, 'sin internet, lo que no viene dentro queda pendiente (no es un fallo)');
    assert.ok(isOffline(new TypeError('fetch failed')) && !isOffline(new Error('HTTP 404')));
    delete process.env.NEXO_SIN_INTERNET; delete process.env.NEXO_PAQUETE;
    ok('sin internet instala lo que viene dentro de Nexo y deja pendiente lo demás');
  }

  fs.rmSync(tmp, { recursive: true, force: true });
})().catch(e => { console.error('✗', e.message); process.exit(1); });
