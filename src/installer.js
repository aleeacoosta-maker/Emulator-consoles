// Instalación automática: instala los emuladores que vienen dentro de Nexo (sin internet), los deja listos
// y comprueba que funcionan. Lo que no puede ir dentro (DuckStation, el firmware de PS3 de Sony y Rosetta de Apple)
// se descarga de su fuente oficial cuando hay internet; si no lo hay, queda pendiente y se completa solo más adelante.
// Nexo no incluye ni descarga BIOS.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const dgram = require('dgram');
const { spawn } = require('child_process');
const { Readable } = require('stream');
const { EMULATORS } = require('./systems');
const { autodetectEmulators } = require('./library');
const { writeTestContent } = require('./testcontent');

const UA = { 'User-Agent': 'Nexo-launcher' };
const CORES = [
  { core: 'fceumm', system: 'nes', name: 'NES' },
  { core: 'snes9x', system: 'snes', name: 'SNES' },
  { core: 'mupen64plus_next', system: 'n64', name: 'N64' },
  { core: 'gambatte', system: 'gb', name: 'Game Boy' },
  { core: 'mgba', system: 'gba', name: 'GBA' },
  { core: 'genesis_plus_gx', system: 'md', name: 'Mega Drive' },
  { core: 'pcsx_rearmed', system: 'ps1', name: 'PS1 (sin BIOS)' },
  { core: 'play', system: 'ps2', name: 'PS2 (sin BIOS)' },
];

// mac-arm (Apple Silicon), mac-intel o win (Windows 64 bits). En otros sistemas no se instala nada automáticamente.
function platform() {
  if (process.platform === 'darwin') return process.arch === 'arm64' ? 'mac-arm' : 'mac-intel';
  if (process.platform === 'win32' && process.arch === 'x64') return 'win';
  return null;
}
const isMac = p => p === 'mac-arm' || p === 'mac-intel';

// ---------- utilidades ----------
const wait = ms => new Promise(r => setTimeout(r, ms));

function run(cmd, args, { input, timeout = 10 * 60 * 1000, cwd } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd, windowsHide: true });
    let out = '', err = '';
    p.stdout.on('data', d => { out += d; });
    p.stderr.on('data', d => { err += d; });
    const t = setTimeout(() => { p.kill('SIGKILL'); reject(new Error(`${path.basename(cmd)} tardó demasiado`)); }, timeout);
    p.on('error', e => { clearTimeout(t); reject(e); });
    p.on('exit', code => { clearTimeout(t); code === 0 ? resolve({ out, err }) : reject(new Error(`${path.basename(cmd)} falló (código ${code}): ${(err || out).trim().slice(-300)}`)); });
    if (input) p.stdin.end(input); else p.stdin.end();
  });
}

async function rmrf(p) { await fsp.rm(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); }

// En Windows el antivirus puede bloquear un momento la carpeta recién extraída: se reintenta
async function moveDir(from, to) {
  for (let i = 0; ; i++) {
    try { await fsp.rename(from, to); return; } catch (e) { if (i >= 10) throw e; await wait(500); }
  }
}

// NEXO_SIN_INTERNET=1 simula un ordenador sin conexión (para las pruebas)
function netFetch(url, opts) {
  if (process.env.NEXO_SIN_INTERNET === '1') return Promise.reject(new TypeError('fetch failed: sin conexión a internet'));
  return fetch(url, opts);
}
// ¿El fallo es por no tener internet (o por no llegar al servidor)?
function isOffline(e) {
  const m = `${e?.message || ''} ${e?.cause?.code || ''} ${e?.cause?.message || ''}`;
  return /fetch failed|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH|timeout|aborted|se quedó parada|sin conexión/i.test(m);
}
// Algo que necesita internet y ahora no lo hay: no es un fallo, se completa solo la próxima vez
class Pending extends Error {}

async function getText(url) {
  const r = await netFetch(url, { headers: UA, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`No se pudo consultar ${new URL(url).host} (HTTP ${r.status})`);
  return r.text();
}
const getJson = async url => JSON.parse(await getText(url));

// Descarga con progreso, reintentos y corte si se queda parada más de 60 s
async function download(url, dest, onProgress) {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const ctrl = new AbortController();
    let stall = setTimeout(() => ctrl.abort(), 60000);
    try {
      const r = await netFetch(url, { headers: UA, signal: ctrl.signal });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const total = Number(r.headers.get('content-length')) || 0;
      const out = fs.createWriteStream(dest + '.part');
      let got = 0, lastTick = 0;
      try {
        for await (const chunk of Readable.fromWeb(r.body)) {
          clearTimeout(stall); stall = setTimeout(() => ctrl.abort(), 60000);
          got += chunk.length;
          if (!out.write(chunk)) await new Promise(res => out.once('drain', res));
          if (onProgress && Date.now() - lastTick > 250) { lastTick = Date.now(); onProgress(got, total); }
        }
      } finally { await new Promise(res => out.end(res)); }
      if (total && got !== total) throw new Error('la descarga llegó incompleta');
      await fsp.rename(dest + '.part', dest);
      if (onProgress) onProgress(got, total || got);
      clearTimeout(stall);
      return;
    } catch (e) {
      clearTimeout(stall); lastErr = e;
      await fsp.rm(dest + '.part', { force: true });
      if (attempt < 3) await wait(2000 * attempt);
    }
  }
  throw new Error(`No se pudo descargar ${path.basename(dest)}: ${lastErr.name === 'AbortError' ? 'la conexión se quedó parada' : lastErr.message}`);
}

// ---------- 7-Zip (va dentro de Nexo) ----------
function sevenZip() {
  const name = process.platform === 'win32' ? '7za.exe' : '7zz';
  const candidates = [
    process.resourcesPath && path.join(process.resourcesPath, '7zip', name),
    path.join(__dirname, '..', 'vendor', '7zip', process.platform === 'win32' ? 'win' : 'mac', name),
  ].filter(Boolean);
  const hit = candidates.find(p => fs.existsSync(p));
  if (!hit) throw new Error('Falta 7-Zip dentro de Nexo');
  if (process.platform !== 'win32') { try { fs.chmodSync(hit, 0o755); } catch { /* solo lectura: ya es ejecutable */ } }
  return hit;
}

async function extract(file, dir) {
  await fsp.mkdir(dir, { recursive: true });
  const lower = file.toLowerCase();
  if (lower.endsWith('.dmg')) {
    const mnt = await fsp.mkdtemp(path.join(os.tmpdir(), 'nexo-dmg-'));
    // "Y" acepta el aviso de licencia que traen algunas imágenes de disco (RetroArch)
    await run('/usr/bin/hdiutil', ['attach', '-nobrowse', '-readonly', '-noautoopen', '-noverify', '-mountpoint', mnt, file], { input: 'Y\n' });
    try {
      const apps = (await fsp.readdir(mnt)).filter(e => e.endsWith('.app'));
      if (!apps.length) throw new Error('la imagen de disco no contiene ninguna app');
      for (const a of apps) await run('/usr/bin/ditto', [path.join(mnt, a), path.join(dir, a)]);
    } finally { await run('/usr/bin/hdiutil', ['detach', mnt, '-force']).catch(() => {}); await rmrf(mnt); }
  } else if (/\.tar\.(xz|gz|bz2)$/.test(lower) && process.platform !== 'win32') {
    await run('/usr/bin/tar', ['-xf', file, '-C', dir]);
  } else if (lower.endsWith('.zip') && process.platform === 'darwin') {
    await run('/usr/bin/ditto', ['-x', '-k', file, dir]); // conserva enlaces y permisos de las .app
  } else if (process.platform === 'darwin') {
    // El tar de macOS también abre .7z y es del sistema (macOS nunca lo bloquea); 7-Zip queda de reserva
    try { await run('/usr/bin/tar', ['-xf', file, '-C', dir]); } catch { await run(sevenZip(), ['x', '-y', '-snl', `-o${dir}`, file]); }
  } else {
    await run(sevenZip(), ['x', '-y', `-o${dir}`, file]);
  }
}

// ---------- emuladores que vienen dentro de Nexo ----------
// scripts/bundle-emulators.js los deja en vendor/emuladores/<sistema>; al compilar van a Resources/emuladores.
const BUNDLE_DIR = { 'mac-arm': 'mac-arm64', 'mac-intel': 'mac-x64', win: 'win-x64' };
function bundle(p) {
  const dirs = [process.env.NEXO_PAQUETE, process.resourcesPath && path.join(process.resourcesPath, 'emuladores'), BUNDLE_DIR[p] && path.join(__dirname, '..', 'vendor', 'emuladores', BUNDLE_DIR[p])].filter(Boolean);
  for (const dir of dirs) {
    try { const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')); if (m.platform === p) return { ...m, dir }; } catch { /* aquí no hay paquete */ }
  }
  return null;
}
function bundled(p, kind, id) {
  const b = bundle(p);
  const e = id ? b?.[kind]?.[id] : b?.[kind];
  const file = e?.file && path.join(b.dir, e.file);
  return file && fs.existsSync(file) ? { ...e, file } : null;
}

// En Mac, lo que se copia de un archivo descargado de internet hereda la «cuarentena» y macOS bloquearía cada
// emulador por separado. Nexo ya lo aprobaste al abrirlo, así que se la quita a lo que instala.
async function unquarantine(dir) {
  if (process.platform !== 'darwin') return;
  await run('/bin/chmod', ['-R', 'u+w', dir]).catch(() => {}); // a los archivos de solo lectura no se les puede quitar
  await run('/usr/bin/xattr', ['-dr', 'com.apple.quarantine', dir]).catch(() => {});
}

// ---------- de dónde sale cada cosa ----------
function niceVersion(tag, file) {
  if (!/^(latest|build-)/i.test(tag)) return tag.replace(/^v\.?/i, '');
  const m = file.match(/v?(\d+\.\d+(?:\.\d+)?(?:-\d+)?)/);
  return m ? m[1] : 'más reciente';
}

async function githubAsset(repo, re) {
  try {
    const r = await getJson(`https://api.github.com/repos/${repo}/releases/latest`);
    const a = (r.assets || []).find(x => re.test(x.name));
    if (a) return { url: a.browser_download_url, name: a.name, version: niceVersion(r.tag_name, a.name) };
  } catch { /* límite de la API de GitHub: se lee la página de la versión */ }
  const res = await netFetch(`https://github.com/${repo}/releases/latest`, { headers: UA, redirect: 'manual', signal: AbortSignal.timeout(30000) });
  const tag = (res.headers.get('location') || '').split('/tag/')[1];
  if (!tag) throw new Error(`No pude saber cuál es la última versión de ${repo}`);
  const html = await getText(`https://github.com/${repo}/releases/expanded_assets/${tag}`);
  for (const m of html.matchAll(/href="(\/[^"]+\/releases\/download\/[^"]+)"/g)) {
    const name = decodeURIComponent(m[1].split('/').pop());
    if (re.test(name)) return { url: 'https://github.com' + m[1], name, version: niceVersion(decodeURIComponent(tag), name) };
  }
  throw new Error(`La última versión de ${repo} no trae archivo para este sistema`);
}

async function retroarchVersion() {
  try { return (await getJson('https://api.github.com/repos/libretro/RetroArch/releases/latest')).tag_name.replace(/^v/, ''); } catch { /* sigue */ }
  const res = await netFetch('https://github.com/libretro/RetroArch/releases/latest', { headers: UA, redirect: 'manual', signal: AbortSignal.timeout(30000) });
  const tag = (res.headers.get('location') || '').split('/tag/')[1];
  if (!tag) throw new Error('No pude saber cuál es la última versión de RetroArch');
  return tag.replace(/^v/, '');
}

const SOURCES = {
  retroarch: async p => {
    const v = await retroarchVersion();
    const url = isMac(p) ? `https://buildbot.libretro.com/stable/${v}/apple/osx/universal/RetroArch_Metal.dmg` : `https://buildbot.libretro.com/stable/${v}/windows/x86_64/RetroArch.7z`;
    return { url, name: path.basename(url), version: v };
  },
  duckstation: p => githubAsset('stenzek/duckstation', isMac(p) ? /^duckstation-mac-release\.zip$/ : /^duckstation-windows-x64-release\.zip$/),
  pcsx2: p => githubAsset('PCSX2/pcsx2', isMac(p) ? /macos-Qt\.tar\.xz$/ : /windows-x64-Qt\.7z$/),
  ppsspp: p => githubAsset('hrydgard/ppsspp', isMac(p) ? /^PPSSPPSDL-macOS-.*\.zip$/ : /Windows-x64\.zip$/),
  dolphin: async p => {
    const d = await getJson('https://dolphin-emu.org/update/latest/beta/');
    const a = (d.artifacts || []).find(x => (isMac(p) ? /^macOS/ : /^Windows x64/).test(x.system));
    if (!a) throw new Error('Dolphin no publica versión para este sistema');
    return { url: a.url, name: path.basename(a.url), version: d.shortrev };
  },
  rpcs3: p => githubAsset({ 'mac-arm': 'RPCS3/rpcs3-binaries-mac-arm64', 'mac-intel': 'RPCS3/rpcs3-binaries-mac', win: 'RPCS3/rpcs3-binaries-win' }[p], /\.7z$/),
  shadps4: p => githubAsset('shadps4-emu/shadPS4', isMac(p) ? /^shadps4-macos-sdl-.*\.zip$/ : /^shadps4-win64-sdl-.*\.zip$/),
};
const EMU_ORDER = ['retroarch', 'duckstation', 'pcsx2', 'ppsspp', 'dolphin', 'rpcs3', 'shadps4'];

function coresDir(retroarchExe) {
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library/Application Support/RetroArch/cores');
  return path.join(path.dirname(retroarchExe), 'cores');
}
const coreExt = () => (process.platform === 'win32' ? '.dll' : process.platform === 'darwin' ? '.dylib' : '.so');
function coreUrl(p, core) {
  const dir = { 'mac-arm': 'apple/osx/arm64', 'mac-intel': 'apple/osx/x86_64', win: 'windows/x86_64' }[p];
  return `https://buildbot.libretro.com/nightly/${dir}/latest/${core}_libretro${p === 'win' ? '.dll' : '.dylib'}.zip`;
}

function rpcs3Data(exe) {
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library/Application Support/rpcs3');
  if (process.platform === 'win32') return path.dirname(exe);
  return path.join(os.homedir(), '.config/rpcs3');
}
function firmwareVersion(exe) {
  try { return (fs.readFileSync(path.join(rpcs3Data(exe), 'dev_flash/vsh/etc/version.txt'), 'utf8').match(/release:([\d.]+)/) || [])[1] || null; } catch { return null; }
}

// Cierra un proceso y los que haya abierto
async function terminate(proc) {
  if (proc.exitCode !== null || proc.signalCode !== null) return;
  if (process.platform === 'win32') { await run('taskkill', ['/PID', String(proc.pid), '/T', '/F']).catch(() => {}); return; }
  proc.kill('SIGTERM');
  for (let i = 0; i < 15 && proc.exitCode === null && proc.signalCode === null; i++) await wait(200);
  if (proc.exitCode === null && proc.signalCode === null) proc.kill('SIGKILL');
}

// ---------- pasos de instalación ----------
async function installEmulator(id, p, ctx, report, { online = false } = {}) {
  const name = EMULATORS[id].name;
  const inc = !online && bundled(p, 'emulators', id);
  let file, version;
  if (inc) {
    ({ file, version } = inc);
    report({ detail: `Instalando ${name}${/^\d/.test(version) ? ' ' + version : ''} (viene dentro de Nexo)…` });
  } else {
    try {
      report({ detail: 'Buscando la última versión…' });
      const src = await SOURCES[id](p);
      file = path.join(ctx.downloads, src.name); version = src.version;
      report({ detail: `Descargando ${name}${/^\d/.test(version) ? ' ' + version : ''} de su web oficial` });
      await download(src.url, file, (got, total) => report({ progress: { got, total } }));
    } catch (e) {
      if (isOffline(e)) throw new Pending('Necesita internet para descargarse de su web oficial: se hará solo la próxima vez que abras Nexo con conexión');
      throw e;
    }
    report({ detail: 'Instalando…', progress: null });
  }
  const stage = path.join(ctx.root, `_${id}-nuevo`);
  await rmrf(stage);
  await extract(file, stage);
  const exe = (await autodetectEmulators(stage, 5))[id];
  if (!exe) throw new Error('No encontré el programa dentro de lo descargado');
  const final = path.join(ctx.root, id);
  await rmrf(final);
  await moveDir(stage, final);
  await unquarantine(final);
  if (!inc) await fsp.rm(file, { force: true });
  return { path: path.join(final, path.relative(stage, exe)), version, bundled: !!inc };
}

async function installCores(p, retroarchExe, ctx, report, force) {
  const dir = coresDir(retroarchExe);
  await fsp.mkdir(dir, { recursive: true });
  const todo = CORES.filter(c => force || !fs.existsSync(path.join(dir, c.core + '_libretro' + coreExt())));
  let n = 0;
  for (const c of todo) {
    const inc = !force && bundled(p, 'cores', c.core);
    report({ detail: `${inc ? 'Instalando' : 'Descargando'} núcleo ${c.name} (${++n} de ${todo.length})`, progress: { got: n - 1, total: todo.length, count: true } });
    const zip = inc ? inc.file : path.join(ctx.downloads, `${c.core}.zip`);
    if (!inc) {
      try { await download(coreUrl(p, c.core), zip); } catch (e) {
        if (isOffline(e)) throw new Pending('Necesita internet para descargar los núcleos que faltan: se hará solo la próxima vez');
        throw e;
      }
    }
    const tmp = path.join(ctx.downloads, `_${c.core}`);
    await rmrf(tmp);
    await extract(zip, tmp);
    const file = c.core + '_libretro' + coreExt();
    await fsp.copyFile(path.join(tmp, file), path.join(dir, file));
    await rmrf(tmp); if (!inc) await fsp.rm(zip, { force: true });
  }
  await unquarantine(dir);
  return todo.length ? `${todo.length} núcleos instalados` : 'Ya estaban instalados';
}

async function installFirmware(exe, ctx, report) {
  const pup = path.join(ctx.downloads, 'PS3UPDAT.PUP');
  try {
    report({ detail: 'Consultando el firmware oficial en los servidores de Sony…' });
    const list = await getText('http://fus01.ps3.update.playstation.net/update/ps3/list/us/ps3-updatelist.txt');
    const url = [...list.matchAll(/CDN=(\S+PS3UPDAT\.PUP)/g)].map(m => m[1]).pop();
    if (!url) throw new Error('Sony no ha devuelto la dirección del firmware');
    report({ detail: 'Descargando el firmware de PS3 desde Sony' });
    await download(url, pup, (got, total) => report({ progress: { got, total } }));
  } catch (e) {
    if (isOffline(e)) throw new Pending('Es de Sony y no puede venir dentro de Nexo: se descargará solo la próxima vez que abras Nexo con internet');
    throw e;
  }
  report({ detail: 'Instalando el firmware en RPCS3…', progress: null });
  // --headless: sin ventana ni la pregunta «¿Instalar firmware?» que RPCS3 hace en modo normal; se cierra solo al acabar
  const proc = spawn(exe, ['--headless', '--installfw', pup], { cwd: path.dirname(exe), stdio: 'ignore', windowsHide: true });
  let exited = false; proc.on('exit', () => { exited = true; }); proc.on('error', () => { exited = true; });
  const t0 = Date.now();
  try {
    while (!exited) {
      if (Date.now() - t0 > 5 * 60 * 1000) throw new Error('La instalación del firmware tardó demasiado');
      await wait(1000);
    }
    if (!firmwareVersion(exe)) throw new Error('RPCS3 no pudo instalar el firmware');
  } finally { await terminate(proc); await fsp.rm(pup, { force: true }); }
  return `Firmware ${firmwareVersion(exe)} instalado`;
}

async function hasInternet() {
  try { await netFetch('https://www.apple.com/', { method: 'HEAD', headers: UA, signal: AbortSignal.timeout(6000) }); return true; } catch { return false; }
}
async function rosettaInstalled() { try { await run('/usr/bin/arch', ['-x86_64', '/usr/bin/true'], { timeout: 20000 }); return true; } catch { return false; } }
async function installRosetta() {
  // macOS pide la contraseña del Mac; Rosetta es el traductor de Apple para programas de Mac con Intel
  await run('/usr/bin/osascript', ['-e', 'do shell script "/usr/sbin/softwareupdate --install-rosetta --agree-to-license" with administrator privileges with prompt "Nexo necesita instalar Rosetta (de Apple) para PCSX2 y shadPS4."']);
}

// Los emuladores actuales necesitan Visual C++ 2015-2022 versión 14.40 o posterior
async function vcRedistInstalled() {
  try {
    const r = await run('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\VisualStudio\\14.0\\VC\\Runtimes\\x64']);
    const val = k => parseInt((r.out.match(new RegExp(`\\b${k}\\s+REG_DWORD\\s+0x([0-9a-f]+)`, 'i')) || [])[1] || '0', 16);
    return val('Installed') === 1 && (val('Major') > 14 || (val('Major') === 14 && val('Minor') >= 40));
  } catch { return false; }
}
async function installVcRedist(p, ctx, report) {
  const inc = bundled(p, 'vcredist');
  const exe = inc ? inc.file : path.join(ctx.downloads, 'vc_redist.x64.exe');
  if (!inc) {
    report({ detail: 'Descargando Visual C++ de Microsoft' });
    try { await download('https://aka.ms/vs/17/release/vc_redist.x64.exe', exe, (got, total) => report({ progress: { got, total } })); } catch (e) {
      if (isOffline(e)) throw new Pending('Necesita internet para descargarse de Microsoft: se hará solo la próxima vez');
      throw e;
    }
  }
  report({ detail: 'Instalando (Windows te pedirá permiso)…', progress: null });
  const ps = `$p = Start-Process -FilePath '${exe.replace(/'/g, "''")}' -ArgumentList '/install','/passive','/norestart' -Verb RunAs -Wait -PassThru; exit $p.ExitCode`;
  try { await run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps]); } catch (e) {
    if (!/código (3010|1638)\b/.test(e.message)) throw new Error('No se pudo instalar Visual C++ (¿se canceló el permiso de Windows?)');
  }
  if (!inc) await fsp.rm(exe, { force: true });
}

// ---------- comprobaciones ----------
// Arranca un núcleo de RetroArch sin ventana con su programa de prueba y mira que de verdad emula.
async function checkCore(raExe, core, rom, ctx) {
  const corePath = path.join(coresDir(raExe), core + '_libretro' + coreExt());
  if (!fs.existsSync(corePath)) return { ok: false, detail: `Falta el núcleo ${path.basename(corePath)}` };
  const port = 55400 + Math.floor(Math.random() * 90);
  const cfg = path.join(ctx.tmp, `retroarch-${core}.cfg`), log = path.join(ctx.tmp, `retroarch-${core}.log`);
  // Vídeo invisible y sonido silenciado; no se guarda nada en la configuración de RetroArch.
  // Todo lo que RetroArch escribiría (historial, partidas, registros…) va a una carpeta temporal de Nexo:
  // en Mac, RetroArch lo guarda en Documentos y macOS pediría permiso a Nexo, dejando la prueba esperando.
  const ra = path.join(ctx.tmp, `retroarch-${core}`);
  const lpl = n => `${n} = "${path.join(ra, n + '.lpl')}"`;
  const dir = n => `${n} = "${path.join(ra, n)}"`;
  await fsp.writeFile(cfg, ['video_driver = "null"', 'audio_mute_enable = "true"', 'network_cmd_enable = "true"', `network_cmd_port = "${port}"`,
    'quit_press_twice = "false"', 'config_save_on_exit = "false"', 'pause_nonactive = "false"', 'video_fullscreen = "false"',
    'history_list_enable = "false"', 'savestate_auto_load = "false"', 'savestate_auto_save = "false"', 'log_to_file = "false"',
    ...['content_history_path', 'content_favorites_path', 'content_image_history_path', 'content_music_history_path', 'content_video_history_path'].map(lpl),
    ...['log_dir', 'playlist_directory', 'savefile_directory', 'savestate_directory', 'system_directory', 'screenshot_directory', 'recording_output_directory',
      'recording_config_directory', 'runtime_log_directory', 'cache_directory', 'core_options_path'].map(dir)].join('\n') + '\n');
  await fsp.rm(log, { force: true });
  const proc = spawn(raExe, [`--appendconfig=${cfg}`, '-v', `--log-file=${log}`, '-L', corePath, rom], { cwd: path.dirname(raExe), stdio: 'ignore', windowsHide: true });
  let exit = null; proc.on('exit', (c, s) => { exit = { c, s }; }); proc.on('error', e => { exit = { e }; });
  const t0 = Date.now(); let geo = null;
  while (!exit && Date.now() - t0 < 20000) {
    await wait(250);
    if (!geo) { try { const m = (await fsp.readFile(log, 'utf8')).match(/Geometry: (\d+x\d+)[^\n]*FPS: ([\d.]+)/); if (m) geo = { at: Date.now(), res: m[1], fps: m[2] }; } catch { /* aún no hay log */ } }
    if (geo && Date.now() - geo.at > 2500) break;
  }
  const ok = !!geo && !exit;
  // Se cierra como si eligieras «Salir»; si el núcleo está ocupado con el programa de prueba, se cierra a la fuerza
  if (!exit) {
    const u = dgram.createSocket('udp4');
    for (let i = 0; i < 3 && !exit; i++) { await new Promise(r => u.send('QUIT', port, '127.0.0.1', () => r())); await wait(700); }
    u.close();
    for (let i = 0; i < 10 && !exit; i++) await wait(200);
    if (!exit) { proc.kill('SIGKILL'); if (process.platform === 'win32') await run('taskkill', ['/PID', String(proc.pid), '/T', '/F']).catch(() => {}); }
  }
  if (ok) return { ok, detail: `Emula a ${Math.round(+geo.fps)} FPS (${geo.res})` };
  if (exit?.e) return { ok: false, detail: `RetroArch no se pudo abrir: ${exit.e.message}` };
  return { ok: false, detail: geo ? 'El núcleo arrancó pero se cerró enseguida' : 'El núcleo no llegó a arrancar el programa de prueba' };
}

// Abre un emulador y mira que arranca (sigue abierto, o termina bien si es una orden de consola)
// expect: texto que el programa escribe cuando funciona (su versión); si aparece, está bien aunque el código de salida no sea 0
async function checkLaunch(exe, args, { mustStay = false, ms = 6000, expect = null } = {}) {
  if (!exe || !fs.existsSync(exe)) return { ok: false, detail: 'No está instalado' };
  const proc = spawn(exe, args, { cwd: path.dirname(exe), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: false });
  let out = '';
  proc.stdout.on('data', d => { out += d; }); proc.stderr.on('data', d => { out += d; });
  let exit = null; proc.on('exit', (c, s) => { exit = { c, s }; }); proc.on('error', e => { exit = { e }; });
  const t0 = Date.now();
  while (!exit && Date.now() - t0 < ms) { await wait(200); if (expect && expect.test(out)) break; }
  const seen = expect && (out.split(/\r?\n/).map(l => l.replace(/\x1b\[[0-9;]*m/g, '').trim()).find(l => expect.test(l)));
  if (seen) { await terminate(proc); return { ok: true, detail: `Funciona · ${seen.slice(0, 80)}` }; }
  if (!exit) { await terminate(proc); return { ok: true, detail: mustStay ? 'Arranca el programa de prueba' : 'Se abre correctamente' }; }
  if (exit.e) return { ok: false, detail: exit.e.code === 'EBADARCH' || /bad cpu/i.test(exit.e.message) ? 'Necesita Rosetta' : `No se pudo abrir: ${exit.e.message}` };
  if (mustStay) return { ok: false, detail: `Se cerró a los ${((Date.now() - t0) / 1000).toFixed(1)} s sin arrancar el programa de prueba` };
  if (exit.c === 0 && !expect) return { ok: true, detail: 'Se abre correctamente' };
  // Terminó sin escribir nada: en Windows algunos programas con ventana no escriben en la consola
  if ((exit.c === 0 || exit.c === 1) && !out.trim()) return { ok: false, silent: true, detail: 'No respondió con su versión' };
  const hint = process.platform === 'win32' && (exit.c === 3221225781 || exit.c === -1073741515) ? ' (falta un componente de Windows: Visual C++)' : '';
  return { ok: false, detail: `Se cerró con error ${exit.c ?? exit.s}${hint}: ${out.trim().split('\n').pop()?.slice(0, 120) || ''}` };
}

// Cada emulador dice su versión y se cierra
const LAUNCH_ARGS = {
  duckstation: [['-version'], /DuckStation Version/i],
  pcsx2: [['-version'], /^PCSX2 v?\d/i],
  ppsspp: [['--version'], /^v?\d+\.\d+/],
  rpcs3: [['--version'], /^RPCS3 v?\d/i],
  shadps4: [['--help'], /shadPS4/i],
};
async function checkEmu(exe, id) {
  const r = await checkLaunch(exe, LAUNCH_ARGS[id][0], { expect: LAUNCH_ARGS[id][1], ms: 30000 });
  if (!r.silent) return r;
  // Si no dice su versión, se comprueba que se abre y se queda abierto
  return checkLaunch(exe, [], { mustStay: true, ms: 8000 });
}

// Lista de comprobaciones (los programas de prueba se crean al empezar a comprobar)
function planChecks(config, ctx) {
  let files = null;
  const tests = new Proxy({}, { get: (_t, k) => (files ||= writeTestContent(path.join(ctx.tmp, 'pruebas')))[k] });
  const emu = id => config.emulators[id]?.path;
  const installed = id => !!(emu(id) && fs.existsSync(emu(id)));
  const needsRosetta = async () => platform() === 'mac-arm' && !(await rosettaInstalled());
  const checks = [
    ...CORES.map(c => ({ id: c.system + (['ps1', 'ps2'].includes(c.system) ? '-sinbios' : ''), name: `${c.name} · RetroArch (${c.core.replace(/_/g, ' ')})`, run: () => { const ra = emu('retroarch'); return ra && fs.existsSync(ra) ? checkCore(ra, c.core, tests[c.system], ctx) : { ok: false, detail: 'RetroArch no está instalado' }; } })),
    { id: 'ps1-bios', name: 'PS1 con BIOS · DuckStation', run: () => (installed('duckstation') ? checkEmu(emu('duckstation'), 'duckstation') : { warn: true, detail: 'Se descargará de su web cuando haya internet. Sin BIOS no hace falta: PS1 funciona con PCSX ReARMed' }) },
    { id: 'ps2-bios', name: 'PS2 con BIOS · PCSX2', run: async () => (await needsRosetta() ? { warn: true, detail: 'Necesita Rosetta de Apple, que se instalará cuando haya internet. Mientras, PS2 funciona con Play!' } : checkEmu(emu('pcsx2'), 'pcsx2')) },
    { id: 'psp', name: 'PSP · PPSSPP', run: () => checkEmu(emu('ppsspp'), 'ppsspp') },
    { id: 'gc', name: 'GameCube y Wii · Dolphin', run: () => checkLaunch(emu('dolphin'), ['-b', '-e', tests.gc], { mustStay: true, ms: 7000 }) },
    { id: 'ps3', name: 'PS3 · RPCS3', run: () => checkEmu(emu('rpcs3'), 'rpcs3') },
    { id: 'ps3-fw', name: 'PS3 · firmware oficial', run: () => { const v = installed('rpcs3') && firmwareVersion(emu('rpcs3')); return v ? { ok: true, detail: `Versión ${v}` } : installed('rpcs3') ? { warn: true, detail: 'Es de Sony: se descargará e instalará solo cuando haya internet' } : { ok: false, detail: 'RPCS3 no está instalado' }; } },
    { id: 'ps4', name: 'PS4 · shadPS4 (experimental)', run: async () => (await needsRosetta() ? { warn: true, detail: 'Necesita Rosetta de Apple, que se instalará cuando haya internet' } : checkEmu(emu('shadps4'), 'shadps4')) },
  ];
  return checks;
}

async function runChecks(checks, report) {
  const results = checks.map(c => ({ id: c.id, name: c.name, status: 'pending', detail: '' }));
  report(results);
  for (let i = 0; i < checks.length; i++) {
    results[i].status = 'working'; report(results);
    // Si algo falla se repite una vez, por si el ordenador estaba ocupado en ese momento
    for (let attempt = 1; attempt <= 2; attempt++) {
      try { const r = await checks[i].run(); results[i].status = r.ok ? 'ok' : r.warn ? 'warn' : 'error'; results[i].detail = r.detail; } catch (e) { results[i].status = 'error'; results[i].detail = e.message; }
      if (results[i].status !== 'error' || attempt === 2) break;
      results[i].detail = 'Repitiendo la prueba…'; report(results); await wait(1500);
    }
    report(results);
  }
  return results;
}

// ---------- todo junto ----------
// opts.force: vuelve a descargar todo de internet. opts.checkOnly: solo comprueba.
// opts.checkIds: solo esas comprobaciones (al completar lo que quedó pendiente). opts.quiet: sin abrir la pantalla.
async function setup(config, dirs, opts, emit) {
  const p = platform();
  const ctx = { root: dirs.root, downloads: path.join(dirs.root, '_descargas'), tmp: path.join(dirs.root, '_comprobacion') };
  await fsp.mkdir(ctx.downloads, { recursive: true }); await fsp.mkdir(ctx.tmp, { recursive: true });
  const plan = planChecks(config, ctx).filter(c => !opts.checkIds || opts.checkIds.includes(c.id));
  const state = { running: true, quiet: !!opts.quiet, phase: opts.checkOnly ? 'check' : 'install', steps: [], checks: plan.map(c => ({ id: c.id, name: c.name, status: 'pending', detail: '' })), platform: p };
  const push = () => emit(JSON.parse(JSON.stringify(state)));
  const step = (id, name) => { const s = { id, name, status: 'pending', detail: '', progress: null }; state.steps.push(s); return s; };

  if (!opts.checkOnly && p) {
    const steps = [];
    if (p === 'win') steps.push([step('vcredist', 'Componentes de Windows (Visual C++)'), async s => {
      if (!opts.force && await vcRedistInstalled()) return 'Ya estaban instalados';
      await installVcRedist(p, ctx, r => Object.assign(s, r) && push()); return 'Instalados';
    }]);
    if (p === 'mac-arm') steps.push([step('rosetta', 'Rosetta de Apple (para PCSX2 y shadPS4)'), async s => {
      if (await rosettaInstalled()) return 'Ya estaba instalada';
      const later = 'Es de Apple y no puede venir dentro de Nexo. Hace falta internet y la contraseña del Mac: se volverá a intentar la próxima vez. Mientras, PS2 funciona con Play!';
      if (!(await hasInternet())) throw new Pending(later); // sin internet no se pide la contraseña para nada
      s.detail = 'macOS te pedirá la contraseña del Mac…'; push();
      try { await installRosetta(); } catch {
        throw new Pending('Es de Apple y no puede venir dentro de Nexo. Hace falta internet y la contraseña del Mac: se volverá a intentar la próxima vez. Mientras, PS2 funciona con Play!');
      }
      return 'Instalada';
    }]);
    for (const id of EMU_ORDER) {
      steps.push([step(id, EMULATORS[id].name + (EMULATORS[id].experimental ? ' (experimental)' : '')), async s => {
        const cur = config.emulators[id]?.path;
        if (!opts.force && cur && fs.existsSync(cur)) return 'Ya estaba instalado';
        const r = await installEmulator(id, p, ctx, x => { Object.assign(s, x); push(); }, { online: !!opts.force });
        config.emulators[id] = { ...config.emulators[id], path: r.path, args: config.emulators[id]?.args || EMULATORS[id].args };
        dirs.save();
        return /^\d/.test(r.version) ? `Versión ${r.version} instalada` : 'Última versión instalada';
      }]);
      if (id === 'retroarch') steps.push([step('cores', 'Núcleos de RetroArch (8 consolas)'), async s => {
        const ra = config.emulators.retroarch?.path;
        if (!ra || !fs.existsSync(ra)) throw new Error('Hace falta RetroArch');
        return installCores(p, ra, ctx, x => { Object.assign(s, x); push(); }, opts.force);
      }]);
      if (id === 'rpcs3') steps.push([step('ps3fw', 'Firmware de PS3 (de Sony)'), async s => {
        const ex = config.emulators.rpcs3?.path;
        if (!ex || !fs.existsSync(ex)) throw new Error('Hace falta RPCS3');
        if (!opts.force && firmwareVersion(ex)) return `Ya estaba instalado (versión ${firmwareVersion(ex)})`;
        return installFirmware(ex, ctx, x => { Object.assign(s, x); push(); });
      }]);
    }
    for (const [s, fn] of steps) {
      s.status = 'working'; push();
      try { s.detail = await fn(s); s.status = 'ok'; } catch (e) { s.status = e instanceof Pending ? 'warn' : 'error'; s.detail = e.message; }
      s.progress = null; push();
    }
  }
  state.phase = 'check'; push();
  state.checks = await runChecks(plan, results => { state.checks = results; push(); });
  await rmrf(ctx.tmp).catch(() => {});
  state.running = false; state.phase = 'done'; state.finishedAt = Date.now();
  // Bien = nada ha fallado. Lo pendiente de internet (warn) no cuenta como fallo.
  state.ok = [...state.steps, ...state.checks].every(x => x.status !== 'error');
  state.pending = [...state.steps, ...state.checks].filter(x => x.status === 'warn').map(x => x.name);
  push();
  return state;
}

module.exports = { setup, platform, extract, download, githubAsset, SOURCES, checkCore, checkLaunch, checkEmu, firmwareVersion, coresDir, coreUrl, installEmulator, bundle, isOffline, Pending, CORES };
