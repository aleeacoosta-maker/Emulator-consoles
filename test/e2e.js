const electron = require('electron'); const { app, BrowserWindow, dialog } = electron;
const path = require('path'); const fs = require('fs'); const { execSync } = require('child_process');
const E = process.env.E; app.setPath('userData', E + '/ud');
// La instalación automática tiene su propia prueba (e2e-offline.js): aquí se da por hecha
if (!fs.existsSync(E + '/ud/nexo.json')) { fs.mkdirSync(E + '/ud', { recursive: true }); fs.writeFileSync(E + '/ud/nexo.json', JSON.stringify({ setup: { done: true } })); }
let next = null; dialog.showOpenDialog = async () => { const r = next; next = null; return r || { canceled: true, filePaths: [] }; };
require(process.env.NEXO_MAIN);
const wait = ms => new Promise(r => setTimeout(r, ms));
// Sale de RetroArch como si eligieras "Salir" en su menú (comando de red; se activa con --appendconfig)
const raQuit = async () => { const u = require('dgram').createSocket('udp4'); for (let i = 0; i < 3; i++) { await new Promise(r => u.send('QUIT', 55355, '127.0.0.1', r)); await wait(700); } u.close(); };
const procs = pat => { try { return execSync(`ps -axo ppid=,command= | grep -E "${pat}" | grep -v grep`).toString().trim().split('\n'); } catch { return []; } };
const results = []; const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`); };
app.whenReady().then(async () => {
  await wait(2000);
  const w = BrowserWindow.getAllWindows()[0]; const errs = [];
  w.webContents.on('console-message', e => { if (e.level === 'error') errs.push(e.message); });
  const js = s => w.webContents.executeJavaScript(s);
  const snap = async n => fs.writeFileSync(path.join(E, 'shots', n), (await w.webContents.capturePage()).toPNG());
  const S = () => js('nexo.state()');
  const byName = async (n) => (await S()).games.find(g => g.fileName === n);

  next = { canceled: false, filePaths: [E + '/USB/juegos'] };
  await js(`addFolder()`); await wait(1500);
  let st = await S();
  check('añadir carpeta y escanear', st.games.length === 16, `${st.games.length} juegos`);

  next = { canceled: false, filePaths: [E + '/sueltos/prueba.sfc'] };
  let r = await js(`nexo.addGame().then(r=>{set(r.state);return r})`);
  check('añadir un juego suelto (SNES)', r.state.games.some(g => g.fileName === 'prueba.sfc' && g.system === 'snes'));

  next = { canceled: false, filePaths: ['/Applications/PPSSPPSDL.app'] };
  st = await js(`nexo.pickEmulator('ppsspp').then(s=>{set(s);return s})`);
  check('elegir PPSSPP por su .app', st.emulators.ppsspp.ok && st.emulators.ppsspp.path.endsWith('Contents/MacOS/PPSSPPSDL'), st.emulators.ppsspp.path);
  check('los 7 emuladores listos', Object.values(st.emulators).every(e => e.ok));

  const nes = await byName('prueba.nes');
  next = { canceled: false, filePaths: [E + '/portada.png'] };
  await js(`nexo.setCover('${nes.id}').then(set)`); await wait(300);
  await js(`nexo.toggleFavorite('${nes.id}').then(set)`);
  await js(`nexo.rename('${nes.id}', 'Mi juego de NES').then(set)`);
  await js(`view={kind:'library',filter:'all'};render();select('${nes.id}')`); await wait(600);
  const img = await js(`(()=>{const i=document.querySelector('#detail img');return i?i.naturalWidth:0})()`);
  check('portada personalizada se ve', img > 0, `ancho ${img}px`);
  st = await S(); const n2 = st.games.find(g => g.id === nes.id);
  check('favorito y renombrar', n2.favorite && n2.title === 'Mi juego de NES');
  await js(`document.querySelector('#search').value='mi juego';document.querySelector('#search').dispatchEvent(new Event('input'))`); await wait(200);
  check('buscador', (await js(`document.querySelectorAll('.card').length`)) === 1);
  await js(`document.querySelector('#search').value='';document.querySelector('#search').dispatchEvent(new Event('input'))`); await wait(200);

  // jugar de verdad: NES con RetroArch
  r = await js(`nexo.launch('${nes.id}')`);
  check('lanzar NES con RetroArch', r.ok, r.error || '');
  await wait(1500); await js(`nexo.state().then(set)`); await wait(300); await snap('1-jugando.png');
  check('marca JUGANDO', (await S()).running.includes(nes.id));
  r = await js(`nexo.launch('${nes.id}')`);
  check('no deja abrirlo dos veces', !!r.error, r.error);
  await wait(6000);
  await raQuit(); await wait(2000);
  st = await S(); const n3 = st.games.find(g => g.id === nes.id);
  check('al cerrar el emulador cuenta el tiempo', !st.running.includes(nes.id) && n3.playTime >= 6 && n3.playCount === 1, `${n3.playTime} s, ${n3.playCount} vez`);

  // GBA con RetroArch (mGBA)
  const gba = await byName('prueba.gba');
  r = await js(`nexo.launch('${gba.id}')`); await wait(5000);
  check('lanzar GBA con RetroArch', r.ok && (await S()).running.includes(gba.id));
  await raQuit(); await wait(2000);

  // PS1 y PS2 sin BIOS → RetroArch con PCSX ReARMed / Play!
  st = await S();
  check('PS1 sin BIOS → PCSX ReARMed', st.systems.ps1.using.core === 'pcsx_rearmed_libretro' && st.systems.ps1.using.reason === 'nobios');
  check('PS2 sin BIOS → Play!', st.systems.ps2.using.core === 'play_libretro');
  for (const [file, core] of [['Prueba PS1 (Nexo).cue', 'pcsx_rearmed'], ['Prueba PS2 (Nexo).iso', 'play']]) {
    const g = await byName(file);
    await js(`select('${g.id}')`); await wait(300);
    const note = await js(`[...document.querySelectorAll('#detail .info')].map(x=>x.textContent).join(' ')`);
    r = await js(`nexo.launch('${g.id}')`); await wait(7000);
    const ra = procs('MacOS/RetroArch');
    check(`abrir ${file} sin BIOS`, r.ok && (await S()).running.includes(g.id) && ra.some(l => l.includes(core + '_libretro')),
      `RetroArch ${ra.length ? 'abierto con ' + core + ' (padre ' + ra[0].trim().split(' ')[0] + ')' : 'NO abierto'}`);
    if (core === 'pcsx_rearmed') { await snap('5-ps1-sin-bios.png'); check('la ficha explica por qué', note.includes('porque DuckStation no tiene BIOS'), note.slice(0, 60) + '…'); }
    // Play! no atiende «Salir» hasta que el juego dibuja un fotograma, y el programa de prueba no dibuja ninguno: se cierra a la fuerza
    if (core === 'play') { try { execSync(`pkill -9 -f play_libretro`); } catch {} } else await raQuit();
    await wait(2500);
    const g2 = (await S()).games.find(x => x.id === g.id);
    check(`al salir de RetroArch cuenta el tiempo (${core})`, !(await S()).running.includes(g.id) && g2.playTime >= 6, `${g2.playTime} s`);
  }

  // juego que el emulador no puede abrir: debe avisar
  const gc = (await S()).games.find(g => g.system === 'gc');
  r = await js(`play('${gc.id}').then(()=>true)`); await wait(4500);
  const err = await js(`(document.querySelector('#detail .err')||{}).textContent||''`);
  await snap('2-aviso.png');
  st = await S();
  check('aviso si el emulador se cierra al abrirse', err.includes('Dolphin se cerró nada más abrirse'), err.slice(0, 70) + '…');
  check('ese intento no cuenta como partida', st.games.find(g => g.id === gc.id).playCount === 0);

  // memoria USB: desconectar y volver a conectar
  fs.renameSync(E + '/USB', E + '/USB-fuera'); await wait(4500);
  st = await S();
  const off = st.games.filter(g => g.offline).length;
  check('desconectar memoria: juegos en gris', off === 16, `${off} en gris, toast: ${await js(`document.querySelector('#toast').textContent`)}`);
  const nOff = st.games.find(g => g.id === nes.id);
  check('…conservando favorito, nombre y horas', nOff.favorite && nOff.title === 'Mi juego de NES' && nOff.playTime >= 6);
  r = await js(`nexo.launch('${nes.id}')`);
  check('no intenta abrir un juego desconectado', !!r.error);
  await js(`select('${nes.id}')`); await wait(300); await snap('3-desconectada.png');
  fs.renameSync(E + '/USB-fuera', E + '/USB'); await wait(4500);
  st = await S();
  check('volver a conectar: juegos disponibles', st.games.filter(g => !g.offline).length === 17);

  await js(`document.querySelector('[data-view=emulators]').click()`); await wait(400);
  await js(`document.querySelector('[data-emu=duckstation]').scrollIntoView()`); await wait(200); await snap('4-emuladores.png');
  const bios = await js(`document.querySelector('[data-emu=duckstation] .biosst').textContent`);
  check('Emuladores muestra el estado de la BIOS', bios.startsWith('No encontrada'), bios);
  await js(`(()=>{const s=document.querySelector('[data-choice=ps1]');s.value='main';s.dispatchEvent(new Event('change'))})()`); await wait(400);
  st = await S(); check('elegir «Siempre DuckStation» funciona', st.systems.ps1.using.emu === 'duckstation');
  await js(`(()=>{const s=document.querySelector('[data-choice=ps1]');s.value='auto';s.dispatchEvent(new Event('change'))})()`); await wait(400);
  st = await S(); check('volver a Automático', st.systems.ps1.using.emu === 'retroarch');
  check('sin errores en la interfaz', errs.length === 0, errs.join(' | '));
  await wait(400);
  const saved = JSON.parse(fs.readFileSync(E + '/ud/nexo.json', 'utf8'));
  check('todo guardado en nexo.json', saved.games.length === 17 && saved.folders.length === 1);
  console.log(`\n${results.filter(Boolean).length}/${results.length} pruebas OK`);
  app.exit(0);
});
