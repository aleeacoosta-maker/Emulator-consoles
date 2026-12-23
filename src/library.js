// Biblioteca: escaneo de carpetas, guardado de la configuración y preparación del lanzamiento.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { identifyFile, identifyDir, GAME_EXTS } = require('./detect');
const { SYSTEMS, EMULATORS } = require('./systems');

const gameId = p => crypto.createHash('sha1').update(path.resolve(p)).digest('hex').slice(0, 12);

// ---------- Escaneo ----------
async function scanFolders(folders, { maxDepth = 6, onProgress } = {}) {
  const found = [];
  let checked = 0;
  async function walk(dir, depth) {
    let entries;
    try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    const hasCue = entries.some(e => e.isFile() && e.name.toLowerCase().endsWith('.cue'));
    for (const e of entries) {
      if (e.name.startsWith('.')) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        const g = await identifyDir(full).catch(() => null);
        if (g) found.push(g);
        else if (depth < maxDepth) await walk(full, depth + 1);
      } else if (e.isFile()) {
        const ext = path.extname(e.name).toLowerCase();
        if (!GAME_EXTS.has(ext)) continue;
        if (ext === '.bin' && hasCue) continue; // las pistas BIN se abren a través de su .cue
        checked++;
        const g = await identifyFile(full).catch(() => null);
        if (g) found.push(g);
        if (onProgress && checked % 10 === 0) onProgress({ checked, found: found.length });
      }
    }
  }
  for (const f of folders) {
    const g = await identifyDir(f).catch(() => null);
    if (g) found.push(g); else await walk(f, 0);
  }
  for (const g of found) g.id = gameId(g.launchPath);
  return found;
}

// ---------- Memorias USB y discos externos ----------
// Los juegos nunca se copian dentro de Nexo: se leen directamente desde la memoria.
function isAvailable(p) { try { fs.statSync(p); return true; } catch { return false; } }

function isUnder(file, folder) {
  const rel = path.relative(folder, file);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

// En Windows una memoria puede cambiar de letra (E: → F:). Busca la misma carpeta en otra unidad.
function relocate(folder) {
  if (process.platform !== 'win32') return null;
  const m = folder.match(/^([A-Za-z]):[\\/](.+)$/);
  if (!m) return null;
  for (const L of 'DEFGHIJKLMNOPQRSTUVWXYZ') {
    if (L === m[1].toUpperCase()) continue;
    const cand = `${L}:\\${m[2]}`;
    if (isAvailable(cand)) return cand;
  }
  return null;
}

// Si una carpeta ha cambiado de sitio, actualiza las rutas de sus juegos sin perder favoritos ni horas
function moveGames(games, from, to) {
  for (const g of games) {
    if (!isUnder(g.launchPath, from)) continue;
    g.path = to + g.path.slice(from.length);
    g.launchPath = to + g.launchPath.slice(from.length);
    g.id = gameId(g.launchPath);
  }
}

// Junta el resultado del escaneo con lo que ya había (favoritos, horas jugadas, portadas…).
// Los juegos de carpetas desconectadas se conservan marcados como "offline".
function mergeLibrary(oldGames, scanned, offlineFolders = []) {
  const prev = new Map(oldGames.map(g => [g.id, g]));
  const now = Date.now();
  const merged = scanned.map(g => {
    const o = prev.get(g.id);
    return {
      ...g,
      title: o?.customTitle || g.title,
      customTitle: o?.customTitle || null,
      favorite: o?.favorite || false,
      cover: o?.cover || null,
      playCount: o?.playCount || 0,
      playTime: o?.playTime || 0,
      lastPlayed: o?.lastPlayed || null,
      added: o?.added || now,
      manual: o?.manual || false,
      offline: false,
    };
  });
  const ids = new Set(merged.map(g => g.id));
  for (const o of oldGames) {
    if (ids.has(o.id)) continue;
    const inOffline = offlineFolders.some(f => isUnder(o.launchPath, f));
    if (o.manual || inOffline) { merged.push({ ...o, offline: !isAvailable(o.launchPath) }); ids.add(o.id); }
  }
  return merged;
}

// ---------- Configuración ----------
function defaultConfig() {
  const emulators = {};
  for (const [id, e] of Object.entries(EMULATORS)) emulators[id] = { path: '', args: e.args };
  const cores = {};
  for (const [id, s] of Object.entries(SYSTEMS)) if (s.core) cores[id] = s.core;
  return { version: 1, folders: [], emulators, cores, emuChoice: {}, games: [] };
}

function createStore(dir) {
  const file = path.join(dir, 'nexo.json');
  let data = defaultConfig();
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const d = defaultConfig();
    data = { ...d, ...raw, emulators: { ...d.emulators, ...raw.emulators }, cores: { ...d.cores, ...raw.cores }, emuChoice: { ...raw.emuChoice } };
  } catch { /* primera vez */ }
  let timer = null;
  return {
    get data() { return data; },
    save() {
      clearTimeout(timer);
      timer = setTimeout(() => {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(file + '.tmp', JSON.stringify(data, null, 2));
        fs.renameSync(file + '.tmp', file);
      }, 150);
    },
    game(id) { return data.games.find(g => g.id === id); },
  };
}

// ---------- Lanzamiento ----------
function splitArgs(template) {
  const out = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(template))) out.push(m[1] ?? m[2] ?? m[3]);
  return out;
}

function coreFile(retroarchExe, coreName) {
  const ext = process.platform === 'win32' ? '.dll' : process.platform === 'darwin' ? '.dylib' : '.so';
  const file = coreName.endsWith(ext) ? coreName : coreName + ext;
  if (path.isAbsolute(coreName)) return coreName;
  const dirs = [path.join(path.dirname(retroarchExe), 'cores')];
  if (process.platform === 'darwin') dirs.push(path.join(os.homedir(), 'Library/Application Support/RetroArch/cores'));
  if (process.platform === 'linux') dirs.push(path.join(os.homedir(), '.config/retroarch/cores'), '/usr/lib/libretro', '/usr/lib/x86_64-linux-gnu/libretro');
  for (const d of dirs) if (fs.existsSync(path.join(d, file))) return path.join(d, file);
  return path.join(dirs[0], file);
}

// ---------- BIOS ----------
const expand = p => p.replace(/^~(?=$|[\\/])/, os.homedir()).replace(/%([^%]+)%/g, (m, v) => process.env[v] || m);

function iniValue(file, section, key) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return null; }
  let cur = null;
  for (const line of text.split(/\r?\n/)) {
    const sec = line.match(/^\s*\[([^\]]+)\]/);
    if (sec) { cur = sec[1].trim(); continue; }
    const kv = line.match(/^\s*([^=;#]+?)\s*=\s*(.*?)\s*$/);
    if (kv && cur === section && kv[1] === key) return kv[2];
  }
  return null;
}

// Carpetas donde el emulador busca la BIOS (según su configuración, o la de por defecto)
function biosDirs(emuId, emuPath) {
  const b = EMULATORS[emuId]?.bios;
  if (!b) return [];
  const roots = [].concat(b.dataDir[process.platform] || []).map(expand);
  if (emuPath) roots.push(path.dirname(emuPath)); // instalación portable (Windows)
  const dirs = [];
  for (const root of roots) {
    const v = iniValue(path.join(root, b.ini), b.section, b.key);
    const d = v && v.trim() ? v.trim() : b.def;
    dirs.push(path.isAbsolute(d) ? d : path.join(root, d));
  }
  return [...new Set(dirs)];
}

// ¿Hay alguna BIOS? (un archivo de 256 KB o más en su carpeta: las de PS1 ocupan 512 KB y las de PS2 4 MB)
function hasBios(emuId, emuPath) {
  for (const d of biosDirs(emuId, emuPath)) {
    let list;
    try { list = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    for (const e of list) {
      if (!e.isFile() || e.name.startsWith('.') || /\.(ini|txt|json|md)$/i.test(e.name)) continue;
      try { if (fs.statSync(path.join(d, e.name)).size >= 256 * 1024) return true; } catch { /* nada */ }
    }
  }
  return false;
}

const emuReady = (config, id) => !!(config.emulators[id]?.path && fs.existsSync(config.emulators[id].path));

// Qué emulador abre una consola. Si el principal necesita BIOS y no la tiene, se usa el de reserva (sin BIOS).
// Devuelve { emu, core, alt, reason }  (reason: 'choice' | 'nobios' | null)
function resolveEmulator(system, config) {
  const sys = SYSTEMS[system];
  const main = { emu: sys.emu, core: sys.core ? (config.cores[system] || sys.core) : null, alt: false, reason: null };
  if (!sys.alt) return main;
  const alt = { emu: sys.alt.emu, core: sys.alt.core, alt: true, name: sys.alt.name };
  const choice = config.emuChoice?.[system] || 'auto';
  if (choice === 'main') return main;
  if (choice === 'alt') return { ...alt, reason: 'choice' };
  if (emuReady(config, sys.emu) && hasBios(sys.emu, config.emulators[sys.emu].path)) return main;
  if (emuReady(config, alt.emu) && fs.existsSync(coreFile(config.emulators[alt.emu].path, alt.core))) return { ...alt, reason: 'nobios' };
  return main;
}

function buildLaunch(game, config) {
  const sys = SYSTEMS[game.system];
  if (!sys) return { error: 'Consola desconocida.' };
  if (!fs.existsSync(game.launchPath)) return { error: `No encuentro el juego en ${game.launchPath}. Si está en una memoria USB o un disco externo, conéctalo y aparecerá solo.` };
  const use = resolveEmulator(game.system, config);
  const emuDef = EMULATORS[use.emu];
  const emu = config.emulators[use.emu] || {};
  if (!emu.path) return { error: `Falta configurar ${emuDef.name}. Ve a Emuladores y elige dónde está instalado.`, emulator: use.emu };
  if (!fs.existsSync(emu.path)) return { error: `No encuentro ${emuDef.name} en ${emu.path}. Revisa la ruta en Emuladores.`, emulator: use.emu };
  let core = null;
  if (use.core) {
    core = coreFile(emu.path, use.core);
    if (!fs.existsSync(core)) return { error: `Falta el núcleo ${path.basename(core)} en RetroArch${use.alt ? ` (para abrir ${sys.name} sin BIOS)` : ` para ${sys.name}`}. Descárgalo desde RetroArch: Actualizador en línea → Descargador de núcleos.`, emulator: use.emu };
  }
  let template = emu.args || emuDef.args;
  if (!template.includes('{rom}')) template += ' {rom}';
  const args = splitArgs(template).map(a => a.replace('{core}', () => core || '').replace('{rom}', () => game.launchPath));
  return { exe: emu.path, args, cwd: path.dirname(emu.path), emu: use.emu, alt: use.alt, ...processCommand(emu.path, args) };
}

// En Mac, las apps (.app) se abren como lo hace el Finder (open -n -W): así la ventana sale delante,
// el emulador no depende de Nexo (si cierras Nexo, el juego sigue) y Nexo sabe igualmente cuándo terminas.
function processCommand(exe, args, platform = process.platform) {
  const m = platform === 'darwin' && exe.match(/^(.+?\.app)\/Contents\/MacOS\/[^/]+$/);
  if (m) return { cmd: '/usr/bin/open', cmdArgs: ['-n', '-W', '-a', m[1], '--args', ...args] };
  return { cmd: exe, cmdArgs: args };
}

// ---------- Apps de macOS (.app) ----------
// El ejecutable real de una .app está en Contents/MacOS y su nombre viene en Info.plist (CFBundleExecutable).
function macAppBinary(appPath) {
  const macDir = path.join(appPath, 'Contents', 'MacOS');
  let bins;
  try { bins = fs.readdirSync(macDir).filter(b => !b.startsWith('.')); } catch { return null; }
  if (!bins.length) return null;
  try {
    const plist = fs.readFileSync(path.join(appPath, 'Contents', 'Info.plist'), 'utf8');
    const m = plist.match(/<key>CFBundleExecutable<\/key>\s*<string>([^<]+)<\/string>/);
    if (m && bins.includes(m[1].trim())) return path.join(macDir, m[1].trim());
  } catch { /* Info.plist binario o ausente */ }
  const stem = path.basename(appPath, '.app').toLowerCase().split(/[ -]/)[0];
  return path.join(macDir, bins.find(b => b.toLowerCase().startsWith(stem)) || bins[0]);
}

// Acepta tanto la ruta del ejecutable como la de la .app (p. ej. /Applications/RetroArch.app)
function resolveEmulatorPath(p) {
  if (typeof p !== 'string') return p;
  const clean = p.trim().replace(/[\\/]+$/, '');
  if (/\.app$/i.test(clean)) { try { if (fs.statSync(clean).isDirectory()) return macAppBinary(clean) || clean; } catch { /* no existe */ } }
  return clean;
}

// Sitios habituales donde se instalan los emuladores en cada sistema: [carpeta, profundidad]
function defaultEmulatorDirs() {
  const home = os.homedir();
  if (process.platform === 'darwin') return [['/Applications', 1], [path.join(home, 'Applications'), 1], [path.join(home, 'Downloads'), 1]];
  if (process.platform === 'win32') {
    const env = process.env;
    return [
      [env.ProgramFiles || 'C:\\Program Files', 2], [env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 2],
      [env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs'), 2], ['C:\\Emuladores', 2], ['C:\\Emulators', 2],
      ['C:\\RetroArch-Win64', 0], ['C:\\RetroArch', 0], [path.join(home, 'Desktop'), 2], [path.join(home, 'Downloads'), 2],
    ].filter(([d]) => d);
  }
  return [['/usr/bin', 0], ['/usr/local/bin', 0], [path.join(home, 'Applications'), 2], [path.join(home, '.local/bin'), 0], ['/opt', 2]];
}

// Busca emuladores dentro de una carpeta (p. ej. C:\Emuladores)
async function autodetectEmulators(root, maxDepth = 4) {
  const hits = {};
  async function walk(dir, depth) {
    let entries;
    try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      const isApp = e.isDirectory() && e.name.toLowerCase().endsWith('.app');
      const name = isApp ? e.name.slice(0, -4) : e.name;
      // Las .app a veces llevan la versión en el nombre (PCSX2-v2.8.2.app)
      const names = isApp ? [name, name.replace(/[-_ ]v?\d[\w.]*$/i, '')] : [name];
      if (e.isFile() || isApp) {
        for (const [id, def] of Object.entries(EMULATORS)) {
          if (hits[id] || !names.some(n => def.exe.test(n))) continue;
          if (isApp) { const bin = macAppBinary(full); if (bin) hits[id] = bin; } else hits[id] = full;
        }
      }
      if (e.isDirectory() && !isApp && depth < maxDepth && !e.name.startsWith('.')) await walk(full, depth + 1);
    }
  }
  await walk(root, 0);
  return hits;
}

// Configura solos los emuladores que falten buscándolos en los sitios habituales. Devuelve { id: ruta }.
async function autoconfigureEmulators(config) {
  const missing = Object.keys(EMULATORS).filter(id => !(config.emulators[id]?.path && fs.existsSync(config.emulators[id].path)));
  if (!missing.length) return {};
  const found = {};
  for (const [dir, depth] of defaultEmulatorDirs()) {
    if (!isAvailable(dir)) continue;
    const hits = await autodetectEmulators(dir, depth);
    for (const id of missing) if (!found[id] && hits[id]) found[id] = hits[id];
    if (missing.every(id => found[id])) break;
  }
  return found;
}

module.exports = { processCommand, resolveEmulator, hasBios, biosDirs, isAvailable, relocate, moveGames, isUnder, scanFolders, mergeLibrary, createStore, buildLaunch, splitArgs, autodetectEmulators, autoconfigureEmulators, resolveEmulatorPath, macAppBinary, gameId };
