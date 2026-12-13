// Consolas y emuladores que soporta Nexo.
// alt: emulador de reserva que NO necesita BIOS (trae una propia, libre). Nexo lo usa cuando el principal no tiene BIOS.
// Nexo NO incluye ningún emulador, juego, BIOS, firmware ni clave:
// solo organiza la biblioteca del usuario y lanza los emuladores que él instale.

const SYSTEMS = {
  nes:   { name: 'NES',        full: 'Nintendo Entertainment System', color: '#d9443b', emu: 'retroarch', core: 'fceumm_libretro', group: 'Retro' },
  snes:  { name: 'SNES',       full: 'Super Nintendo',                color: '#7b5cd6', emu: 'retroarch', core: 'snes9x_libretro', group: 'Retro' },
  n64:   { name: 'N64',        full: 'Nintendo 64',                   color: '#2f9e5b', emu: 'retroarch', core: 'mupen64plus_next_libretro', group: 'Retro' },
  gb:    { name: 'Game Boy',   full: 'Game Boy / Game Boy Color',     color: '#8ea33b', emu: 'retroarch', core: 'gambatte_libretro', group: 'Retro' },
  gba:   { name: 'GBA',        full: 'Game Boy Advance',              color: '#5161c9', emu: 'retroarch', core: 'mgba_libretro', group: 'Retro' },
  md:    { name: 'Mega Drive', full: 'Sega Mega Drive / Genesis',     color: '#3b6fd8', emu: 'retroarch', core: 'genesis_plus_gx_libretro', group: 'Retro' },
  ps1:   { name: 'PS1',        full: 'PlayStation',                   color: '#8d96a3', emu: 'duckstation', group: 'PlayStation',
           alt: { emu: 'retroarch', core: 'pcsx_rearmed_libretro', name: 'RetroArch · PCSX ReARMed' } },
  ps2:   { name: 'PS2',        full: 'PlayStation 2',                 color: '#2b4fd1', emu: 'pcsx2', group: 'PlayStation',
           alt: { emu: 'retroarch', core: 'play_libretro', name: 'RetroArch · Play!' } },
  psp:   { name: 'PSP',        full: 'PlayStation Portable',          color: '#5a6478', emu: 'ppsspp', group: 'PlayStation' },
  ps3:   { name: 'PS3',        full: 'PlayStation 3',                 color: '#b0263a', emu: 'rpcs3', group: 'PlayStation' },
  ps4:   { name: 'PS4',        full: 'PlayStation 4',                 color: '#1f6fd6', emu: 'shadps4', group: 'PlayStation', experimental: true },
  gc:    { name: 'GameCube',   full: 'Nintendo GameCube',             color: '#6a4fc4', emu: 'dolphin', group: 'Nintendo' },
  wii:   { name: 'Wii',        full: 'Nintendo Wii',                  color: '#36a9d6', emu: 'dolphin', group: 'Nintendo' },
  gcwii: { name: 'GC / Wii',   full: 'GameCube / Wii (comprimido)',   color: '#4f86c6', emu: 'dolphin', group: 'Nintendo' },
};

const EMULATORS = {
  retroarch: {
    name: 'RetroArch', site: 'https://www.retroarch.com/', args: '-L {core} {rom}',
    exe: /^retroarch(\.exe|\.appimage)?$/i,
    needs: 'Los núcleos (cores) de NES, SNES, N64, Game Boy, GBA, Mega Drive, PS1 y PS2 vienen dentro de Nexo y se instalan solos. Si cambias a otro núcleo, se descarga desde RetroArch: Menú principal → Actualizador en línea → Descargador de núcleos.',
  },
  duckstation: {
    name: 'DuckStation', site: 'https://www.duckstation.org/', args: '-batch -- {rom}',
    exe: /^duckstation[\w.-]*\.(exe|appimage)$|^duckstation(-qt)?$/i,
    needs: 'Funciona mejor con la BIOS de PlayStation volcada de tu propia consola. Sin BIOS, Nexo abre los juegos de PS1 con RetroArch (núcleo PCSX ReARMed), que trae una BIOS libre.',
    bios: { dataDir: { darwin: '~/Library/Application Support/DuckStation', win32: ['%LOCALAPPDATA%/DuckStation', '~/Documents/DuckStation'], linux: '~/.local/share/duckstation' }, ini: 'settings.ini', section: 'BIOS', key: 'SearchDirectory', def: 'bios' },
  },
  pcsx2: {
    name: 'PCSX2', site: 'https://pcsx2.net/', args: '-batch -- {rom}',
    exe: /^pcsx2[\w.-]*\.(exe|appimage)$|^pcsx2(-qt)?$/i,
    needs: 'Funciona mejor con la BIOS de PS2 volcada de tu propia consola (la web de PCSX2 explica cómo). Sin BIOS, Nexo abre los juegos de PS2 con RetroArch (núcleo Play!), que no la necesita aunque es menos compatible.',
    bios: { dataDir: { darwin: '~/Library/Application Support/PCSX2', win32: ['~/Documents/PCSX2'], linux: '~/.config/PCSX2' }, ini: 'inis/PCSX2.ini', section: 'Folders', key: 'Bios', def: 'bios' },
  },
  ppsspp: {
    name: 'PPSSPP', site: 'https://www.ppsspp.org/', args: '{rom}',
    exe: /^ppsspp(windows(64)?|sdl|qt)?(\.exe|\.appimage)?$/i,
    needs: 'No necesita BIOS.',
  },
  dolphin: {
    name: 'Dolphin', site: 'https://dolphin-emu.org/', args: '-b -e {rom}',
    exe: /^dolphin(-emu)?(\.exe|\.appimage)?$/i,
    needs: 'No necesita BIOS.',
  },
  rpcs3: {
    name: 'RPCS3', site: 'https://rpcs3.net/', args: '--no-gui {rom}',
    exe: /^rpcs3(\.exe|\.appimage)?$/i,
    needs: 'Necesita el firmware oficial de PS3, que Sony ofrece gratis: no puede venir dentro de Nexo, así que Nexo lo descarga de los servidores de Sony y lo instala solo en cuanto hay internet. Los juegos funcionan mejor como carpeta (con PS3_GAME dentro) que como ISO.',
  },
  shadps4: {
    name: 'shadPS4', site: 'https://shadps4.net/', args: '{rom}', experimental: true,
    exe: /^shadps4(\.exe|\.appimage)?$/i,
    needs: 'Experimental: muchos juegos todavía fallan o van lentos. Algunos necesitan módulos de sistema volcados de tu propia PS4.',
  },
};

module.exports = { SYSTEMS, EMULATORS };
