// Descarga de sus webs oficiales los emuladores que van DENTRO de Nexo, para que funcione sin internet.
// Uso: node scripts/bundle-emulators.js mac-arm64 | mac-x64 | win-x64   (sin nada: los tres)
// Deja los archivos originales, sin tocar, en vendor/emuladores/<sistema>/ junto con manifest.json y LICENCIAS.txt.
// DuckStation no se incluye: su autor considera los paquetes una modificación y su licencia no las permite.
// El firmware de PS3 (Sony) y Rosetta (Apple) tampoco: Nexo los instala desde su fuente oficial cuando hay internet.
const fs = require('fs');
const path = require('path');
const { SOURCES, CORES, download, coreUrl } = require('../src/installer');

const TARGETS = { 'mac-arm64': 'mac-arm', 'mac-x64': 'mac-intel', 'win-x64': 'win' };
const BUNDLED = ['retroarch', 'pcsx2', 'ppsspp', 'dolphin', 'rpcs3', 'shadps4'];
const LICENSES = {
  retroarch: ['RetroArch', 'GPL-3.0', 'https://github.com/libretro/RetroArch'],
  pcsx2: ['PCSX2', 'GPL-3.0', 'https://github.com/PCSX2/pcsx2'],
  ppsspp: ['PPSSPP', 'GPL-2.0 o posterior', 'https://github.com/hrydgard/ppsspp'],
  dolphin: ['Dolphin', 'GPL-2.0 o posterior', 'https://github.com/dolphin-emu/dolphin'],
  rpcs3: ['RPCS3', 'GPL-2.0', 'https://github.com/RPCS3/rpcs3'],
  shadps4: ['shadPS4', 'GPL-2.0', 'https://github.com/shadps4-emu/shadPS4'],
  fceumm: ['Núcleo FCEUmm (NES)', 'GPL-2.0', 'https://github.com/libretro/libretro-fceumm'],
  snes9x: ['Núcleo Snes9x (SNES)', 'Licencia de Snes9x: uso y redistribución gratuitos, no comerciales', 'https://github.com/libretro/snes9x'],
  mupen64plus_next: ['Núcleo Mupen64Plus-Next (N64)', 'GPL-2.0', 'https://github.com/libretro/mupen64plus-libretro-nx'],
  gambatte: ['Núcleo Gambatte (Game Boy)', 'GPL-2.0', 'https://github.com/libretro/gambatte-libretro'],
  mgba: ['Núcleo mGBA (GBA)', 'MPL-2.0', 'https://github.com/libretro/mgba'],
  genesis_plus_gx: ['Núcleo Genesis Plus GX (Mega Drive)', 'Licencia de Genesis Plus GX: redistribución gratuita, no comercial', 'https://github.com/libretro/Genesis-Plus-GX'],
  pcsx_rearmed: ['Núcleo PCSX ReARMed (PS1)', 'GPL-2.0', 'https://github.com/libretro/pcsx_rearmed'],
  play: ['Núcleo Play! (PS2)', 'BSD-2-Clause', 'https://github.com/jpd002/Play-'],
};

async function bundle(target) {
  const p = TARGETS[target];
  const dir = path.join(__dirname, '..', 'vendor', 'emuladores', target);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, 'cores'), { recursive: true });
  const manifest = { platform: p, created: new Date().toISOString(), emulators: {}, cores: {} };
  const lic = [];
  for (const id of BUNDLED) {
    const src = await SOURCES[id](p);
    await download(src.url, path.join(dir, src.name));
    manifest.emulators[id] = { file: src.name, version: src.version, url: src.url };
    const [name, license, repo] = LICENSES[id];
    lic.push(`${name} ${src.version}\n  Licencia: ${license}\n  Código fuente: ${repo}\n  Archivo original: ${src.url}`);
    console.log(`  ${target}: ${id} ${src.version} (${(fs.statSync(path.join(dir, src.name)).size / 1e6).toFixed(0)} MB)`);
  }
  for (const c of CORES) {
    const url = coreUrl(p, c.core);
    const file = `cores/${c.core}.zip`;
    await download(url, path.join(dir, file));
    manifest.cores[c.core] = { file, url };
    const [name, license, repo] = LICENSES[c.core];
    lic.push(`${name}\n  Licencia: ${license}\n  Código fuente: ${repo}\n  Archivo original: ${url}`);
  }
  if (p === 'win') {
    await download('https://aka.ms/vs/17/release/vc_redist.x64.exe', path.join(dir, 'vc_redist.x64.exe'));
    manifest.vcredist = { file: 'vc_redist.x64.exe' };
    lic.push('Microsoft Visual C++ Redistributable (x64)\n  Licencia: Microsoft, componente redistribuible de Visual Studio\n  Archivo original: https://aka.ms/vs/17/release/vc_redist.x64.exe');
  }
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  fs.writeFileSync(path.join(dir, 'LICENCIAS.txt'),
    'Programas incluidos en Nexo, sin modificar, tal como los publican sus autores.\n' +
    'Nexo es gratuito y no comercial: no lo vendas (algunas licencias lo prohíben).\n\n' + lic.join('\n\n') + '\n');
  console.log(`✓ ${target} listo`);
}

(async () => {
  const targets = process.argv[2] ? [process.argv[2]] : Object.keys(TARGETS);
  for (const t of targets) {
    if (!TARGETS[t]) throw new Error(`Sistema desconocido: ${t}`);
    await bundle(t);
  }
})().catch(e => { console.error('✗', e.message); process.exit(1); });
