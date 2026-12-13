// Identifica a qué consola pertenece un archivo o carpeta de juego,
// leyendo las cabeceras del propio archivo (no solo la extensión).
const fsp = require('fs').promises;
const path = require('path');

const EXT_SIMPLE = {
  '.nes': 'nes', '.fds': 'nes',
  '.sfc': 'snes', '.smc': 'snes',
  '.n64': 'n64', '.z64': 'n64', '.v64': 'n64',
  '.gb': 'gb', '.gbc': 'gb',
  '.gba': 'gba',
  '.md': 'md', '.gen': 'md', '.smd': 'md',
  '.cso': 'psp', '.pbp': 'psp',
};
const EXT_INSPECT = ['.iso', '.bin', '.cue', '.chd', '.gcm', '.wbfs', '.rvz', '.wia', '.gcz'];
const GAME_EXTS = new Set([...Object.keys(EXT_SIMPLE), ...EXT_INSPECT]);

const GC_MAGIC = 0xC2339F3D;
const WII_MAGIC = 0x5D1C9EA3;

async function readAt(fh, pos, len) {
  const b = Buffer.alloc(len);
  const { bytesRead } = await fh.read(b, 0, len, pos);
  return b.subarray(0, bytesRead);
}

function cleanTitle(s) {
  const t = s.replace(/[_]+/g, ' ').replace(/\s*[([][^)\]]*[)\]]/g, '').replace(/\s+/g, ' ').trim();
  return t || s;
}

function cString(buf, start, max) {
  const end = buf.indexOf(0, start);
  return buf.toString('latin1', start, end === -1 || end > start + max ? start + max : end).trim();
}

// ---------- PARAM.SFO (PSP, PS3, PS4) ----------
function parseSfo(buf) {
  if (buf.length < 0x14 || buf.toString('latin1', 0, 4) !== '\0PSF') return null;
  const keyStart = buf.readUInt32LE(0x08);
  const dataStart = buf.readUInt32LE(0x0C);
  const count = buf.readUInt32LE(0x10);
  const out = {};
  for (let i = 0; i < count && 0x14 + i * 16 + 16 <= buf.length; i++) {
    const e = 0x14 + i * 16;
    const keyOff = buf.readUInt16LE(e);
    const fmt = buf.readUInt16LE(e + 2);
    const len = buf.readUInt32LE(e + 4);
    const off = buf.readUInt32LE(e + 12);
    const key = cString(buf, keyStart + keyOff, 64);
    const p = dataStart + off;
    if (p + len > buf.length) continue;
    out[key] = fmt === 0x0404 ? buf.readUInt32LE(p) : buf.toString('utf8', p, p + len).replace(/\0+$/, '');
  }
  return out;
}

// ---------- ISO 9660 (también BIN de CD en modo 1 / modo 2) ----------
async function openIso(fh) {
  const layouts = [{ ss: 2048, off: 0 }, { ss: 2352, off: 24 }, { ss: 2352, off: 16 }];
  for (const l of layouts) {
    const b = await readAt(fh, 16 * l.ss + l.off, 6);
    if (b.length === 6 && b[0] === 1 && b.toString('latin1', 1, 6) === 'CD001') return makeIso(fh, l);
  }
  return null;
}

function makeIso(fh, l) {
  const sector = async (lba, n = 1) => {
    if (l.ss === 2048) return readAt(fh, lba * 2048, n * 2048);
    const parts = [];
    for (let i = 0; i < n; i++) parts.push(await readAt(fh, (lba + i) * l.ss + l.off, 2048));
    return Buffer.concat(parts);
  };
  async function readDir(lba, size) {
    const buf = await sector(lba, Math.min(Math.ceil(size / 2048), 64));
    const out = [];
    let p = 0;
    while (p < buf.length) {
      const len = buf[p];
      if (len === 0) { p = (Math.floor(p / 2048) + 1) * 2048; continue; }
      if (p + 33 > buf.length) break;
      const nl = buf[p + 32];
      if (!(nl === 1 && buf[p + 33] <= 1)) {
        const name = buf.toString('latin1', p + 33, p + 33 + nl).replace(/;\d+$/, '').replace(/\.$/, '');
        out.push({ upper: name.toUpperCase(), lba: buf.readUInt32LE(p + 2), size: buf.readUInt32LE(p + 10), dir: !!(buf[p + 25] & 2) });
      }
      p += len;
    }
    return out;
  }
  let root = null;
  return {
    async find(parts) {
      if (!root) { const pvd = await sector(16); root = await readDir(pvd.readUInt32LE(158), pvd.readUInt32LE(166)); }
      let entries = root, e = null;
      for (let i = 0; i < parts.length; i++) {
        e = entries.find(x => x.upper === parts[i].toUpperCase());
        if (!e) return null;
        if (i < parts.length - 1) { if (!e.dir) return null; entries = await readDir(e.lba, e.size); }
      }
      return e;
    },
    async read(e, max = 65536) {
      const len = Math.min(e.size, max);
      return (await sector(e.lba, Math.ceil(len / 2048))).subarray(0, len);
    },
  };
}

function parseSystemCnf(text) {
  const fmt = s => { const b = s.split(/[\\/:]/).pop(); const m = b.match(/^([A-Z]{4})[_-]?(\d{3})\.?(\d{2})/i); return m ? `${m[1].toUpperCase()}-${m[2]}${m[3]}` : b; };
  const m2 = text.match(/BOOT2\s*=\s*(\S+?)(;|\s|$)/i);
  if (m2) return { system: 'ps2', serial: fmt(m2[1]) };
  const m1 = text.match(/BOOT\s*=\s*(\S+?)(;|\s|$)/i);
  if (m1) return { system: 'ps1', serial: fmt(m1[1]) };
  return null;
}

async function inspectIso(fh) {
  const iso = await openIso(fh);
  if (!iso) return null;
  const cnf = await iso.find(['SYSTEM.CNF']);
  if (cnf) { const r = parseSystemCnf((await iso.read(cnf, 4096)).toString('latin1')); if (r) return r; }
  const pspSfo = await iso.find(['PSP_GAME', 'PARAM.SFO']);
  if (pspSfo || await iso.find(['UMD_DATA.BIN'])) {
    const sfo = pspSfo ? parseSfo(await iso.read(pspSfo)) : null;
    return { system: 'psp', title: sfo?.TITLE, serial: sfo?.DISC_ID };
  }
  const ps3Sfo = await iso.find(['PS3_GAME', 'PARAM.SFO']);
  if (ps3Sfo || await iso.find(['PS3_DISC.SFB'])) {
    const sfo = ps3Sfo ? parseSfo(await iso.read(ps3Sfo)) : null;
    return { system: 'ps3', title: sfo?.TITLE, serial: sfo?.TITLE_ID };
  }
  return { system: 'ps1' }; // CD ISO 9660 sin pistas claras: lo más habitual es PS1
}

function nintendoHeader(buf, base = 0) {
  if (buf.length < base + 0x60) return null;
  const id = buf.toString('latin1', base, base + 6).replace(/\0/g, '');
  const title = cString(buf, base + 0x20, 0x60);
  if (buf.readUInt32BE(base + 0x1C) === GC_MAGIC) return { system: 'gc', title, serial: id };
  if (buf.readUInt32BE(base + 0x18) === WII_MAGIC) return { system: 'wii', title, serial: id };
  return null;
}

async function inspectFile(file, ext, fh, size) {
  if (ext === '.iso' || ext === '.gcm') {
    const nh = nintendoHeader(await readAt(fh, 0, 0x100));
    if (nh) return nh;
    return inspectIso(fh);
  }
  if (ext === '.wbfs') {
    const h = await readAt(fh, 0, 16);
    if (h.toString('latin1', 0, 4) === 'WBFS') {
      const sec = 1 << h[8];
      const nh = nintendoHeader(await readAt(fh, sec, 0x100));
      if (nh) return nh;
    }
    return { system: 'wii' };
  }
  if (ext === '.rvz' || ext === '.wia') {
    // Cabecera WIA/RVZ: tipo de disco en 0x48 (1 = GameCube, 2 = Wii) y copia de la cabecera del disco en 0x58
    const h = await readAt(fh, 0, 0x100);
    const magic = h.toString('latin1', 0, 3);
    if ((magic === 'WIA' || magic === 'RVZ') && h.length >= 0xD8) {
      const nh = nintendoHeader(h, 0x58);
      if (nh) return nh;
      const t = h.readUInt32BE(0x48);
      if (t === 1) return { system: 'gc' };
      if (t === 2) return { system: 'wii' };
    }
    return { system: 'gcwii' };
  }
  if (ext === '.gcz') return { system: 'gcwii' };
  if (ext === '.bin') {
    const r = await inspectIso(fh);
    if (r) return r;
    const h = await readAt(fh, 0x100, 4);
    if (h.toString('latin1') === 'SEGA') return { system: 'md' };
    return null;
  }
  if (ext === '.cue') {
    const text = (await readAt(fh, 0, 8192)).toString('latin1');
    const m = text.match(/FILE\s+"([^"]+)"/i) || text.match(/FILE\s+(\S+)/i);
    if (m) {
      try {
        const bh = await fsp.open(path.join(path.dirname(file), m[1]), 'r');
        try { const r = await inspectIso(bh); if (r) return r; } finally { await bh.close(); }
      } catch { /* el BIN no está: seguimos */ }
    }
    return { system: 'ps1' };
  }
  if (ext === '.chd') {
    // Los CHD no indican la consola: los de más de ~800 MB son casi siempre DVD de PS2
    return { system: size > 800 * 1024 * 1024 ? 'ps2' : 'ps1' };
  }
  return null;
}

async function identifyFile(file) {
  const ext = path.extname(file).toLowerCase();
  if (!GAME_EXTS.has(ext)) return null;
  const base = path.basename(file, path.extname(file));
  const stat = await fsp.stat(file);
  let info = null;
  if (EXT_SIMPLE[ext]) info = { system: EXT_SIMPLE[ext] };
  else {
    const fh = await fsp.open(file, 'r');
    try { info = await inspectFile(file, ext, fh, stat.size); } finally { await fh.close(); }
  }
  if (!info) return null;
  return {
    system: info.system,
    title: (info.title && info.title.trim()) || cleanTitle(base),
    fileName: path.basename(file),
    serial: info.serial || null,
    path: file,
    launchPath: file,
    size: stat.size,
  };
}

async function exists(p) { try { await fsp.access(p); return true; } catch { return false; } }

async function findCase(dir, name) {
  try {
    const list = await fsp.readdir(dir);
    const hit = list.find(n => n.toLowerCase() === name.toLowerCase());
    return hit ? path.join(dir, hit) : null;
  } catch { return null; }
}

async function sfoAt(p) { try { return parseSfo(await fsp.readFile(p)); } catch { return null; } }

// Carpetas de juego de PS3 (disco o descargado) y PS4 (volcado con eboot.bin)
async function identifyDir(dir) {
  const name = cleanTitle(path.basename(dir));
  // PS4: eboot.bin + sce_sys/param.sfo
  const eboot4 = await findCase(dir, 'eboot.bin');
  const sceSys = await findCase(dir, 'sce_sys');
  if (eboot4 && sceSys) {
    const sfoPath = await findCase(sceSys, 'param.sfo');
    const sfo = sfoPath ? await sfoAt(sfoPath) : null;
    return { system: 'ps4', title: sfo?.TITLE || name, serial: sfo?.TITLE_ID || null, path: dir, launchPath: eboot4, fileName: path.basename(dir), size: null };
  }
  // PS3 disco: PS3_GAME/USRDIR/EBOOT.BIN
  const ps3Game = await findCase(dir, 'PS3_GAME');
  const base = ps3Game || dir;
  const usrdir = await findCase(base, 'USRDIR');
  const sfoPath = await findCase(base, 'PARAM.SFO');
  if (usrdir && sfoPath) {
    const eboot = await findCase(usrdir, 'EBOOT.BIN');
    if (eboot) {
      const sfo = await sfoAt(sfoPath);
      return { system: 'ps3', title: sfo?.TITLE || name, serial: sfo?.TITLE_ID || null, path: dir, launchPath: eboot, fileName: path.basename(dir), size: null };
    }
  }
  return null;
}

module.exports = { identifyFile, identifyDir, parseSfo, parseSystemCnf, cleanTitle, GAME_EXTS, exists };
