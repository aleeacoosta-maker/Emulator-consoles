// Uso: python3 test/make_fixtures.py /tmp/nexo-fx && node test/detect.test.js /tmp/nexo-fx
const assert = require('assert');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { scanFolders, mergeLibrary, buildLaunch, splitArgs, autodetectEmulators, createStore, resolveEmulatorPath, resolveEmulator, biosDirs, hasBios, processCommand } = require('../src/library');

const FX = process.argv[2] || '/tmp/nexo-fx';

(async () => {
  const games = await scanFolders([FX]);
  // las claves usan / también en Windows
  const by = Object.fromEntries(games.map(g => [path.relative(FX, g.path).split(path.sep).join('/'), g]));
  const expect = {
    'ps2/Gran Aventura (Europe).iso': { system: 'ps2', title: 'Gran Aventura', serial: 'SLES-52345' },
    'ps1/Juego Uno (USA).cue': { system: 'ps1', title: 'Juego Uno', serial: 'SCUS-94426' },
    'psp/Heroes.iso': { system: 'psp', title: 'Héroes Portátiles', serial: 'ULES01234' },
    'ps3iso/ps3.iso': { system: 'ps3' },
    'nin/cubo.iso': { system: 'gc', title: 'Cubo Fantastico', serial: 'GXXE01' },
    'nin/wii.iso': { system: 'wii', title: 'Wii Deport' },
    'nin/comp.rvz': { system: 'wii', title: 'Wii Deport' },
    'nin/w.wbfs': { system: 'wii', title: 'Wii Deport' },
    'consolas/PS4/CUSA00001': { system: 'ps4', title: 'Aventura Cuatro', serial: 'CUSA00001' },
    'consolas/PS3/BLES00001': { system: 'ps3', title: 'Tres Reinos', serial: 'BLES00001' },
    'retro/Super_Salto [!].nes': { system: 'nes', title: 'Super Salto' },
    'retro/Erizo.bin': { system: 'md' },
  };
  for (const [k, exp] of Object.entries(expect)) {
    assert.ok(by[k], `no detectado: ${k}`);
    for (const [f, v] of Object.entries(exp)) assert.strictEqual(by[k][f], v, `${k}.${f}: ${by[k][f]} != ${v}`);
  }
  assert.ok(!by['ps1/Juego Uno (USA).bin'], 'la pista .bin con .cue no debe salir aparte');
  assert.ok(!by['retro/basura.bin'], 'basura.bin no es un juego');
  assert.strictEqual(games.length, Object.keys(expect).length);
  assert.ok(by['consolas/PS4/CUSA00001'].launchPath.endsWith('eboot.bin'));
  assert.ok(by['consolas/PS3/BLES00001'].launchPath.endsWith(path.join('USRDIR', 'EBOOT.BIN')));
  console.log(`✓ detección: ${games.length} juegos`);

  // merge conserva favoritos y horas
  const old = [{ ...games[0], favorite: true, playTime: 300, customTitle: 'Mi nombre' }];
  const merged = mergeLibrary(old, games);
  const m0 = merged.find(g => g.id === games[0].id);
  assert.ok(m0.favorite && m0.playTime === 300 && m0.title === 'Mi nombre');
  console.log('✓ fusión de biblioteca');

  // argumentos
  assert.deepStrictEqual(splitArgs('-b -e {rom}'), ['-b', '-e', '{rom}']);
  assert.deepStrictEqual(splitArgs('-x "a b" {rom}'), ['-x', 'a b', '{rom}']);

  // lanzamiento con emuladores falsos
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-emu-'));
  fs.mkdirSync(path.join(tmp, 'RetroArch', 'cores'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'PCSX2'));
  const ra = path.join(tmp, 'RetroArch', 'retroarch.exe'); fs.writeFileSync(ra, '');
  fs.writeFileSync(path.join(tmp, 'RetroArch', 'cores', 'fceumm_libretro.so'), '');
  fs.writeFileSync(path.join(tmp, 'PCSX2', 'pcsx2-qt.exe'), '');
  fs.writeFileSync(path.join(tmp, 'PCSX2', 'pcsx2.ini'), '');
  const found = await autodetectEmulators(tmp);
  assert.strictEqual(found.retroarch, ra);
  assert.ok(found.pcsx2.endsWith('pcsx2-qt.exe'));
  // apps de macOS: el ejecutable sale de Info.plist (CFBundleExecutable)
  const mkApp = (name, bins, exe) => {
    const app = path.join(tmp, 'Apps', `${name}.app`);
    fs.mkdirSync(path.join(app, 'Contents', 'MacOS'), { recursive: true });
    for (const b of bins) fs.writeFileSync(path.join(app, 'Contents', 'MacOS', b), '');
    if (exe) fs.writeFileSync(path.join(app, 'Contents', 'Info.plist'), `<plist><dict><key>CFBundleExecutable</key>\n<string>${exe}</string></dict></plist>`);
    return app;
  };
  const duck = mkApp('DuckStation', ['crashpad_handler', 'DuckStation'], 'DuckStation');
  mkApp('Dolphin', ['Dolphin']);
  mkApp('Notas', ['Notas']);
  assert.strictEqual(resolveEmulatorPath(duck), path.join(duck, 'Contents', 'MacOS', 'DuckStation'));
  assert.strictEqual(resolveEmulatorPath(duck + '/'), path.join(duck, 'Contents', 'MacOS', 'DuckStation'));
  assert.strictEqual(resolveEmulatorPath('  /no/existe/x.exe '), '/no/existe/x.exe');
  const apps = await autodetectEmulators(path.join(tmp, 'Apps'), 1);
  assert.strictEqual(apps.duckstation, path.join(duck, 'Contents', 'MacOS', 'DuckStation'));
  assert.ok(apps.dolphin.endsWith(path.join('Dolphin.app', 'Contents', 'MacOS', 'Dolphin')));
  assert.strictEqual(Object.keys(apps).length, 2);
  console.log('✓ autodetección de emuladores');

  const store = createStore(tmp);
  store.data.emulators.pcsx2.path = found.pcsx2;
  store.data.emulators.retroarch.path = ra;
  store.data.emuChoice = { ps2: 'main' }; // aquí se prueban los argumentos de PCSX2
  const ps2 = buildLaunch(by['ps2/Gran Aventura (Europe).iso'], store.data);
  store.data.emuChoice = {};
  assert.deepStrictEqual(ps2.args, ['-batch', '--', by['ps2/Gran Aventura (Europe).iso'].path]);
  const nes = buildLaunch(by['retro/Super_Salto [!].nes'], store.data);
  if (process.platform === 'linux') assert.deepStrictEqual(nes.args, ['-L', path.join(tmp, 'RetroArch', 'cores', 'fceumm_libretro.so'), by['retro/Super_Salto [!].nes'].path]);
  store.data.cores.md = 'nucleo_que_no_existe_libretro'; // no depender de los núcleos instalados en este equipo
  const md = buildLaunch(by['retro/Erizo.bin'], store.data);
  assert.ok(md.error && md.error.includes('núcleo'), 'debe avisar de que falta el núcleo');
  const gc = buildLaunch(by['nin/cubo.iso'], store.data);
  assert.ok(gc.error && gc.error.includes('Dolphin'));
  // Un nombre con $ o con {core} llega al emulador tal cual
  const raro = path.join(tmp, "Cash $$ & $& {core}.iso"); fs.writeFileSync(raro, '');
  assert.strictEqual(buildLaunch({ ...by['ps2/Gran Aventura (Europe).iso'], launchPath: raro }, { ...store.data, emuChoice: { ps2: 'main' } }).args.at(-1), raro);
  console.log('✓ preparación del lanzamiento');

  // PS1/PS2 sin BIOS: se abren con RetroArch (PCSX ReARMed / Play!); con BIOS, con DuckStation / PCSX2
  const realHome = process.env.HOME, realProfile = process.env.USERPROFILE, realLocal = process.env.LOCALAPPDATA;
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-home-'));
  process.env.HOME = process.env.USERPROFILE = home; process.env.LOCALAPPDATA = path.join(home, 'AppData', 'Local');
  try {
    const coreExt = process.platform === 'win32' ? '.dll' : process.platform === 'darwin' ? '.dylib' : '.so';
    for (const c of ['pcsx_rearmed_libretro', 'play_libretro']) fs.writeFileSync(path.join(tmp, 'RetroArch', 'cores', c + coreExt), '');
    const duckExe = path.join(tmp, 'duckstation-qt'); fs.writeFileSync(duckExe, '');
    store.data.emulators.duckstation.path = duckExe;
    const ps1 = by['ps1/Juego Uno (USA).cue'];
    let use = resolveEmulator('ps1', store.data);
    assert.deepStrictEqual([use.emu, use.core, use.reason], ['retroarch', 'pcsx_rearmed_libretro', 'nobios']);
    let l = buildLaunch(ps1, store.data);
    assert.ok(l.alt && l.args[0] === '-L' && l.args[1].endsWith('pcsx_rearmed_libretro' + coreExt) && l.args[2] === ps1.path);
    assert.strictEqual(resolveEmulator('ps2', store.data).core, 'play_libretro');
    // con BIOS en la carpeta del emulador → DuckStation
    const bdir = biosDirs('duckstation', duckExe)[0];
    fs.mkdirSync(bdir, { recursive: true }); fs.writeFileSync(path.join(bdir, 'notas.txt'), 'x'.repeat(300000));
    assert.ok(!hasBios('duckstation', duckExe), 'un .txt no es una BIOS');
    fs.writeFileSync(path.join(bdir, 'scph1001.bin'), Buffer.alloc(512 * 1024));
    assert.ok(hasBios('duckstation', duckExe));
    use = resolveEmulator('ps1', store.data);
    assert.deepStrictEqual([use.emu, use.alt], ['duckstation', false]);
    // la carpeta de BIOS configurada en el propio emulador también cuenta (PCSX2: [Folders] Bios)
    const pcsx2Exe = path.join(tmp, 'PCSX2', 'pcsx2-qt.exe'); store.data.emulators.pcsx2.path = pcsx2Exe;
    const custom = path.join(home, 'mis-bios'); fs.mkdirSync(custom);
    const ini = path.join(path.dirname(biosDirs('pcsx2', pcsx2Exe)[0]), 'inis', 'PCSX2.ini');
    fs.mkdirSync(path.dirname(ini), { recursive: true }); fs.writeFileSync(ini, `[UI]\nBios = otra\n[Folders]\nBios = ${custom}\n`);
    assert.ok(biosDirs('pcsx2', pcsx2Exe).includes(custom));
    assert.strictEqual(resolveEmulator('ps2', store.data).emu, 'retroarch');
    fs.writeFileSync(path.join(custom, 'SCPH-70012.BIN'), Buffer.alloc(4 * 1024 * 1024));
    assert.strictEqual(resolveEmulator('ps2', store.data).emu, 'pcsx2');
    // elección manual
    store.data.emuChoice = { ps1: 'alt' }; assert.strictEqual(resolveEmulator('ps1', store.data).reason, 'choice');
    store.data.emuChoice = { ps1: 'main' }; fs.rmSync(bdir, { recursive: true }); assert.strictEqual(resolveEmulator('ps1', store.data).emu, 'duckstation');
    store.data.emuChoice = {};
    assert.strictEqual(resolveEmulator('psp', store.data).emu, 'ppsspp');
  } finally { process.env.HOME = realHome; process.env.USERPROFILE = realProfile; process.env.LOCALAPPDATA = realLocal; }
  console.log('✓ PS1/PS2 sin BIOS usan el emulador de reserva');

  // En Mac las .app se abren con open -n -W; lo demás, directamente
  assert.deepStrictEqual(processCommand('/Applications/RetroArch.app/Contents/MacOS/RetroArch', ['-L', 'c', 'r'], 'darwin'),
    { cmd: '/usr/bin/open', cmdArgs: ['-n', '-W', '-a', '/Applications/RetroArch.app', '--args', '-L', 'c', 'r'] });
  assert.deepStrictEqual(processCommand('/Applications/shadPS4/shadps4', ['x'], 'darwin'), { cmd: '/Applications/shadPS4/shadps4', cmdArgs: ['x'] });
  assert.deepStrictEqual(processCommand('/Applications/RetroArch.app/Contents/MacOS/RetroArch', ['r'], 'linux').cmd, '/Applications/RetroArch.app/Contents/MacOS/RetroArch');
  console.log('✓ forma de abrir los emuladores');
  console.log('Todo OK');
})().catch(e => { console.error('✗', e.message); process.exit(1); });
