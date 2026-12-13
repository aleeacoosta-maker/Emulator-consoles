const { app, BrowserWindow, ipcMain, dialog, shell, protocol, net } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');
const { SYSTEMS, EMULATORS } = require('./src/systems');
const { resolveEmulator, hasBios, scanFolders, mergeLibrary, createStore, buildLaunch, autodetectEmulators, autoconfigureEmulators, resolveEmulatorPath, gameId, isAvailable, relocate, moveGames } = require('./src/library');

const APPS_DIR = process.platform === 'darwin' ? '/Applications' : undefined;
const { identifyFile, identifyDir } = require('./src/detect');
const installer = require('./src/installer');

protocol.registerSchemesAsPrivileged([{ scheme: 'cover', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

let win;
let store;
const running = new Map(); // id del juego -> { proc, start }

function send(channel, payload) { if (win && !win.isDestroyed()) win.webContents.send('nexo-event', { channel, payload }); }

function publicState() {
  const d = store.data;
  const systems = Object.fromEntries(Object.entries(SYSTEMS).map(([k, v]) => [k, { ...v, using: resolveEmulator(k, d), choice: d.emuChoice?.[k] || 'auto' }]));
  const emulators = Object.fromEntries(Object.entries(EMULATORS).map(([k, v]) => [k, {
    name: v.name, site: v.site, defaultArgs: v.args, needs: v.needs, experimental: !!v.experimental,
    path: d.emulators[k]?.path || '', args: d.emulators[k]?.args || v.args,
    ok: !!(d.emulators[k]?.path && fs.existsSync(d.emulators[k].path)),
    bios: v.bios ? hasBios(k, d.emulators[k]?.path) : null,
  }]));
  const setup = { ...d.setup, running: !!setupRun, supported: !!installer.platform() };
  return { folders: d.folders.map(f => ({ path: f, online: isAvailable(f) })), cores: d.cores, games: d.games, systems, emulators, running: [...running.keys()], platform: process.platform, setup };
}

let scanning = null;
async function rescan() {
  if (scanning) return scanning;
  scanning = (async () => {
    const d = store.data;
    // ¿Alguna memoria ha vuelto con otra letra de unidad?
    d.folders = d.folders.map(f => {
      if (isAvailable(f)) return f;
      const to = relocate(f);
      if (to) { moveGames(d.games, f, to); return to; }
      return f;
    });
    d.folders = [...new Set(d.folders)];
    const online = d.folders.filter(isAvailable);
    const offline = d.folders.filter(f => !online.includes(f));
    send('scan', { status: 'start' });
    const scanned = await scanFolders(online, { onProgress: p => send('scan', { status: 'progress', ...p }) });
    d.games = mergeLibrary(d.games, scanned, offline);
    store.save();
    send('scan', { status: 'done', found: d.games.filter(g => !g.offline).length, offline: d.games.filter(g => g.offline).length });
    lastDrives = drivesSignature();
    return publicState();
  })();
  try { return await scanning; } finally { scanning = null; }
}

// Vigila si se conecta o desconecta una memoria USB o un disco externo
function drivesSignature() {
  const d = store.data;
  const roots = new Set(d.folders);
  for (const g of d.games) if (g.manual) roots.add(g.launchPath);
  return [...roots].map(r => (isAvailable(r) ? '1' : '0') + r).join('|');
}
let lastDrives = '';
function watchDrives() {
  setInterval(async () => {
    if (scanning) return;
    const sig = drivesSignature();
    if (sig === lastDrives && !store.data.folders.some(f => !isAvailable(f) && relocate(f))) return;
    const before = store.data.games.filter(g => !g.offline).length;
    const state = await rescan();
    const after = state.games.filter(g => !g.offline).length;
    send('state', state);
    if (after > before) send('notice', `Memoria conectada: ${after - before} juegos disponibles`);
    else if (after < before) send('notice', `Memoria desconectada: ${before - after} juegos no disponibles hasta que la conectes`);
  }, 3000);
}

// ---------- instalación y comprobación automáticas ----------
// La primera vez descarga todos los emuladores de sus webs oficiales y luego comprueba que cada uno funciona.
let setupState = null;
let setupRun = null;
function runSetup(opts = {}) {
  if (setupRun) return setupRun;
  if (!installer.platform()) return Promise.resolve(null);
  setupRun = (async () => {
    const d = store.data;
    try {
      const st = await installer.setup(d, { root: path.join(app.getPath('userData'), 'emuladores'), save: () => { store.save(); send('state', publicState()); } },
        { force: !!opts.force, checkOnly: !!opts.checkOnly, checkIds: opts.checkIds, quiet: !!opts.quiet }, s => { setupState = s; send('setup', s); });
      const installOk = st.steps.every(x => x.status !== 'error'); // lo pendiente de internet no impide jugar
      const fresh = st.checks.map(c => ({ id: c.id, name: c.name, status: c.status, detail: c.detail }));
      // Si solo se repitieron algunas comprobaciones, se conservan las demás
      const checks = opts.checkIds && d.setup?.checks ? d.setup.checks.map(c => fresh.find(x => x.id === c.id) || c) : fresh;
      d.setup = {
        done: !!d.setup?.done || installOk, ok: checks.every(c => c.status !== 'error') && st.ok, at: Date.now(), checks,
        failedSteps: st.steps.filter(x => x.status === 'error').map(x => ({ name: x.name, detail: x.detail })),
        pendingSteps: st.steps.filter(x => x.status === 'warn').map(x => ({ name: x.name, detail: x.detail })),
        pending: checks.filter(c => c.status === 'warn').map(c => c.id),
      };
    } catch (e) {
      setupState = { ...(setupState || { steps: [], checks: [] }), running: false, phase: 'done', ok: false, error: e.message };
      send('setup', setupState);
    } finally {
      setupRun = null;
      store.save();
      send('state', publicState());
    }
  })();
  return setupRun;
}

// Al abrir Nexo, busca solo los emuladores que falten en las carpetas habituales (Aplicaciones, Archivos de programa…)
async function autoconfigure() {
  if (process.env.NEXO_SIN_AUTODETECCION === '1') return; // solo para probar la instalación desde cero
  try {
    const found = await autoconfigureEmulators(store.data);
    const ids = Object.keys(found);
    if (!ids.length) return;
    for (const id of ids) store.data.emulators[id] = { ...store.data.emulators[id], path: found[id] };
    store.save();
    const notify = () => { send('state', publicState()); send('notice', `Emuladores configurados automáticamente: ${ids.map(k => EMULATORS[k].name).join(', ')}`); };
    if (win && win.webContents.isLoading()) win.webContents.once('did-finish-load', notify); else notify();
  } catch { /* no es grave: se pueden configurar a mano */ }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 900, minHeight: 600,
    backgroundColor: '#0e1014', title: 'Nexo',
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
}

app.whenReady().then(() => {
  store = createStore(app.getPath('userData'));

  protocol.handle('cover', req => {
    const id = new URL(req.url).hostname;
    const g = store.game(id);
    if (!g?.cover || !fs.existsSync(g.cover)) return new Response('', { status: 404 });
    return net.fetch(pathToFileURL(g.cover).toString());
  });

  ipcMain.handle('state', () => publicState());
  ipcMain.handle('setup-state', () => setupState);
  ipcMain.handle('setup-run', (_e, opts) => {
    const o = opts && typeof opts === 'object' ? opts : {};
    // No se reinstala un emulador mientras se está jugando con él
    if (o.force === true && running.size) { send('notice', 'Cierra el juego antes de actualizar los emuladores'); return publicState(); }
    if (!setupRun) { setupState = null; runSetup({ force: o.force === true, checkOnly: o.checkOnly === true }); }
    return publicState();
  });
  ipcMain.handle('rescan', () => rescan());

  ipcMain.handle('add-folder', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Elige una carpeta con juegos', properties: ['openDirectory', 'multiSelections'] });
    if (r.canceled) return publicState();
    for (const f of r.filePaths) if (!store.data.folders.includes(f)) store.data.folders.push(f);
    store.save();
    return rescan();
  });

  ipcMain.handle('remove-folder', (_e, folder) => {
    store.data.folders = store.data.folders.filter(f => f !== folder);
    store.save();
    return rescan();
  });

  ipcMain.handle('add-game', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Añadir un juego', properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Juegos', extensions: ['iso', 'bin', 'cue', 'chd', 'cso', 'pbp', 'gcm', 'wbfs', 'rvz', 'wia', 'gcz', 'nes', 'sfc', 'smc', 'n64', 'z64', 'v64', 'gb', 'gbc', 'gba', 'md', 'gen', 'smd', 'fds'] }, { name: 'Todos', extensions: ['*'] }],
    });
    const failed = [];
    if (!r.canceled) {
      for (const f of r.filePaths) {
        const g = await identifyFile(f).catch(() => null);
        if (!g) { failed.push(path.basename(f)); continue; }
        g.id = gameId(g.launchPath);
        if (!store.game(g.id)) store.data.games.push({ ...g, manual: true, favorite: false, playCount: 0, playTime: 0, added: Date.now() });
      }
      store.save();
    }
    return { state: publicState(), failed };
  });

  ipcMain.handle('add-game-folder', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Carpeta de un juego de PS3 o PS4', properties: ['openDirectory'] });
    if (r.canceled) return { state: publicState() };
    const g = await identifyDir(r.filePaths[0]).catch(() => null);
    if (!g) return { state: publicState(), failed: [path.basename(r.filePaths[0])] };
    g.id = gameId(g.launchPath);
    if (!store.game(g.id)) store.data.games.push({ ...g, manual: true, favorite: false, playCount: 0, playTime: 0, added: Date.now() });
    store.save();
    return { state: publicState(), failed: [] };
  });

  ipcMain.handle('pick-emulator', async (_e, id) => {
    if (!EMULATORS[id]) return publicState();
    const r = await dialog.showOpenDialog(win, { title: `¿Dónde está ${EMULATORS[id].name}?`, defaultPath: APPS_DIR, properties: ['openFile'] });
    if (r.canceled) return publicState();
    store.data.emulators[id] = { ...store.data.emulators[id], path: resolveEmulatorPath(r.filePaths[0]) };
    store.save();
    return publicState();
  });

  ipcMain.handle('set-emulator', (_e, id, patch) => {
    if (!EMULATORS[id]) return publicState();
    const cur = store.data.emulators[id] || {};
    store.data.emulators[id] = { path: typeof patch.path === 'string' ? resolveEmulatorPath(patch.path) : cur.path, args: typeof patch.args === 'string' && patch.args.trim() ? patch.args : EMULATORS[id].args };
    store.save();
    return publicState();
  });

  ipcMain.handle('set-emu-choice', (_e, system, choice) => {
    if (SYSTEMS[system]?.alt && ['auto', 'main', 'alt'].includes(choice)) { store.data.emuChoice[system] = choice; store.save(); }
    return publicState();
  });

  ipcMain.handle('set-core', (_e, system, core) => {
    if (SYSTEMS[system]?.core && typeof core === 'string') { store.data.cores[system] = core.trim() || SYSTEMS[system].core; store.save(); }
    return publicState();
  });

  ipcMain.handle('autodetect', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Carpeta donde tienes instalados los emuladores', defaultPath: APPS_DIR, properties: ['openDirectory'] });
    if (r.canceled) return { state: publicState(), found: null };
    const hits = await autodetectEmulators(r.filePaths[0]);
    for (const [id, p] of Object.entries(hits)) store.data.emulators[id] = { ...store.data.emulators[id], path: p };
    store.save();
    return { state: publicState(), found: Object.keys(hits).map(k => EMULATORS[k].name) };
  });

  ipcMain.handle('launch', (_e, id) => {
    const g = store.game(id);
    if (!g) return { error: 'Juego no encontrado.' };
    if (running.has(id)) return { error: 'Este juego ya está abierto.' };
    const l = buildLaunch(g, store.data);
    if (l.error) return l;
    if (l.emu === 'rpcs3' && !installer.firmwareVersion(l.exe)) {
      return { error: 'Falta el firmware de PS3. Es de Sony y no puede venir dentro de Nexo: se descarga e instala solo cuando abres Nexo con internet.', emulator: 'rpcs3' };
    }
    let proc;
    try { proc = spawn(l.cmd, l.cmdArgs, { cwd: l.cwd, stdio: 'ignore', windowsHide: false }); } catch (err) { return { error: `No se pudo abrir el emulador: ${err.message}` }; }
    const start = Date.now();
    running.set(id, { proc, start });
    const prevPlayed = g.lastPlayed, prevCount = g.playCount || 0;
    g.lastPlayed = start; g.playCount = prevCount + 1; store.save();
    const emuName = EMULATORS[l.emu].name;
    proc.on('error', err => { running.delete(id); send('launch-error', { id, message: `No se pudo abrir el emulador: ${err.message}` }); send('state', publicState()); });
    proc.on('exit', (code, signal) => {
      if (!running.has(id)) return; // ya se avisó con 'error'
      running.delete(id);
      // Mientras se juega la biblioteca puede haberse vuelto a escanear (memoria USB, juego nuevo…),
      // así que hay que guardar en la ficha actual del juego, no en la que había al lanzarlo.
      const cur = store.game(id) || store.data.games.find(x => x.launchPath === g.launchPath) || g;
      const ms = Date.now() - start;
      const secs = Math.round(ms / 1000);
      if (secs > 5) { cur.playTime = (cur.playTime || 0) + secs; store.save(); }
      // Si el emulador se cierra nada más abrirse, casi seguro que no ha podido arrancar el juego:
      // algunos (Dolphin, DuckStation) se cierran sin mostrar ningún mensaje.
      if (ms < 4000 && !signal) {
        cur.lastPlayed = prevPlayed; cur.playCount = prevCount; store.save();
        send('launch-error', { id, emulator: l.emu, message: `${emuName} se cerró nada más abrirse${code ? ` (código ${code})` : ''}, así que no pudo arrancar el juego. Suele ser por una de estas causas: ${emuName} ya estaba abierto (ciérralo y vuelve a intentarlo), falta la BIOS o el firmware, el archivo del juego está dañado o incompleto, o es la primera vez que abres ${emuName} y necesita configurarse. Para ver el motivo exacto, abre el juego directamente desde ${emuName}.` });
      }
      send('state', publicState());
    });
    return { ok: true, state: publicState() };
  });

  ipcMain.handle('toggle-favorite', (_e, id) => { const g = store.game(id); if (g) { g.favorite = !g.favorite; store.save(); } return publicState(); });

  ipcMain.handle('rename', (_e, id, title) => {
    const g = store.game(id);
    if (g && typeof title === 'string' && title.trim()) { g.title = title.trim(); g.customTitle = title.trim(); store.save(); }
    return publicState();
  });

  ipcMain.handle('set-cover', async (_e, id) => {
    const g = store.game(id);
    if (!g) return publicState();
    const r = await dialog.showOpenDialog(win, { title: 'Elige una portada', properties: ['openFile'], filters: [{ name: 'Imágenes', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] });
    if (r.canceled) return publicState();
    const dir = path.join(app.getPath('userData'), 'covers');
    fs.mkdirSync(dir, { recursive: true });
    const dest = path.join(dir, `${id}-${Date.now()}${path.extname(r.filePaths[0]).toLowerCase()}`);
    fs.copyFileSync(r.filePaths[0], dest);
    if (g.cover && g.cover.startsWith(dir)) try { fs.unlinkSync(g.cover); } catch { /* nada */ }
    g.cover = dest; store.save();
    return publicState();
  });

  ipcMain.handle('remove-game', (_e, id) => {
    store.data.games = store.data.games.filter(g => g.id !== id);
    store.save();
    return publicState();
  });

  ipcMain.handle('show-in-folder', (_e, id) => { const g = store.game(id); if (g) shell.showItemInFolder(g.launchPath); });

  ipcMain.handle('open-site', (_e, emuId) => { const e = EMULATORS[emuId]; if (e) shell.openExternal(e.site); });

  lastDrives = drivesSignature();
  watchDrives();
  createWindow();
  // Primero se usan los emuladores que ya hubiera instalados; después se descarga lo que falte y se comprueba todo
  autoconfigure().then(() => {
    if (!installer.platform()) return;
    const su = store.data.setup;
    const start = o => (win.webContents.isLoading() ? win.webContents.once('did-finish-load', () => runSetup(o)) : runSetup(o));
    if (!su?.done) start({});
    // Lo que quedó pendiente por no haber internet se completa solo, sin abrir la pantalla
    else if (su.pending?.length || su.pendingSteps?.length) start({ quiet: true, checkIds: su.pending || [] });
  });
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
