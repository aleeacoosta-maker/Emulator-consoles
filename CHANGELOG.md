# Registro de cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y [versionado semántico](https://semver.org/lang/es/).

## [Sin publicar]

### Corregido
- Los juegos con `$` en el nombre (por ejemplo `Ca$$h.iso`) ya se abren: antes Nexo le pasaba al emulador una ruta cambiada.

## [0.4.0] — 2026-12-11

### Añadido
- **Plug and play:** RetroArch (con sus 8 núcleos), PCSX2, PPSSPP, Dolphin, RPCS3 y shadPS4 vienen **dentro de Nexo** y se instalan **sin internet** la primera vez que se abre. En Windows también va dentro Visual C++ de Microsoft.
- Lo que no puede ir dentro (firmware de PS3, DuckStation y Rosetta) queda marcado con **!** si no hay internet, y Nexo lo completa solo, sin molestar, la próxima vez que se abre con conexión.
- *Emuladores › Actualizar todos (internet)* descarga de cada web oficial la versión más nueva.
- `npm run bundle` (`scripts/bundle-emulators.js`) prepara los emuladores que van dentro de cada versión, con su `LICENCIAS.txt`.
- `test/e2e-offline.js`: instalación completa desde cero sin internet y luego con internet.

### Corregido
- La instalación del firmware de PS3 ya no se queda esperando: RPCS3 se abre sin ventanas (`--headless`).
- Ninguna biblioteca de RPCS3 se queda en cuarentena en macOS (había archivos de solo lectura).
- Al terminar la preparación, la lista vuelve arriba en vez de quedarse al final.

## [0.3.1] — 2026-12-11

### Corregido
- macOS: la comprobación de NES ya no se queda esperando un permiso de acceso a *Documentos* al abrir Nexo como app normal.
- La comprobación completa es más rápida (menos de un minuto).

## [0.3.0] — 2026-12-11

### Añadido
- Pantalla **Preparando Nexo**: la primera vez descarga de su web oficial e instala todos los emuladores y comprueba que funcionan (15 comprobaciones, con un programa de prueba para cada núcleo).
- Versión para Mac con procesador Intel.
- `LEEME.txt` con los pasos de instalación.

## [0.2.1] — 2026-12-11

### Añadido
- Busca solos los emuladores instalados en *Aplicaciones* (Mac) y *Archivos de programa* (Windows).
- En Mac se puede elegir directamente la `.app` de un emulador; Nexo encuentra el programa de dentro.
- Icono para Mac y firma ad-hoc.

### Corregido
- `npm install` descarga Electron correctamente (`postinstall`).

## [0.2.0] — 2026-12-11

### Añadido
- Primera versión: biblioteca con detección de consola por cabecera, PS1 y PS2 sin BIOS, juegos en memorias USB, favoritos, recientes, portadas y tiempo jugado.

[0.4.0]: https://github.com/aleeacoosta-maker/Emulator-consoles/releases/tag/v0.4.0
