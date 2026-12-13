# Arquitectura de Nexo

Nexo es una app de [Electron](https://www.electronjs.org/) sin servidor ni base de datos: una ventana con la biblioteca, un proceso principal que lee los juegos y abre los emuladores, y un instalador que deja los emuladores listos la primera vez.

```mermaid
flowchart LR
  UI["Interfaz<br/>renderer/"] -- "window.nexo (preload.js)" --> Main["Proceso principal<br/>main.js"]
  Main --> Lib["src/library.js<br/>biblioteca y lanzamiento"]
  Main --> Inst["src/installer.js<br/>instalación y comprobación"]
  Lib --> Det["src/detect.js<br/>qué consola es cada archivo"]
  Lib --> Sys["src/systems.js<br/>consolas y emuladores"]
  Inst --> Sys
  Inst --> Test["src/testcontent.js<br/>programas de prueba"]
  Lib --> Cfg[("nexo.json")]
  Inst --> Emus[("Emuladores<br/>carpeta de datos de Nexo")]
```

La interfaz no tiene acceso al sistema (`contextIsolation`, `sandbox` y sin `nodeIntegration`): solo puede usar las funciones que expone `preload.js`, que llegan a `main.js` por IPC (`state`, `setup-run`, `add-folder`, `launch`, `set-emulator`…).

## Primer arranque: instalación automática

Los emuladores van dentro de la app (`Resources/emuladores`, con su `manifest.json`), tal como se descargan de su web oficial. `src/installer.js` los descomprime en la carpeta de datos de Nexo, les quita la cuarentena de macOS y comprueba que funcionan.

```mermaid
flowchart TD
  A([Se abre Nexo]) --> B{¿Ya se preparó?}
  B -- No --> C["Preparando Nexo"]
  B -- "Sí, con pendientes (!)" --> Q["Reintento silencioso<br/>solo de lo pendiente"]
  B -- Sí --> L([Biblioteca])
  C --> W["Windows: Visual C++<br/>(va dentro)"]
  C --> R["Mac con chip Apple: Rosetta<br/>(de Apple, necesita internet)"]
  C --> E["RetroArch · PCSX2 · PPSSPP · Dolphin · RPCS3 · shadPS4<br/>desde lo que va dentro, sin internet"]
  E --> N["8 núcleos de RetroArch<br/>(van dentro)"]
  E --> D["DuckStation<br/>(de su web, necesita internet)"]
  E --> F["Firmware de PS3<br/>(de Sony, necesita internet)<br/>rpcs3 --headless --installfw"]
  W & R & N & D & F --> K["15 comprobaciones<br/>cada núcleo emula un programa de prueba"]
  K --> S["✓ funciona · ! pendiente de internet · ✕ error"]
  S --> L
  Q --> K
```

- Cada paso puede acabar en **✓**, **!** (`Pending`: falta internet; no cuenta como fallo) o **✕**.
- Lo pendiente se guarda en `nexo.json` (`setup.pending`) y en el siguiente arranque se reintenta en silencio (`setup({ quiet: true, checkIds })`).
- Si no hay nada dentro de la app (por ejemplo con `npm start`), el instalador descarga cada emulador de su web oficial.
- `NEXO_SIN_INTERNET=1` simula un ordenador sin conexión y `NEXO_PAQUETE=<carpeta>` usa otra carpeta de emuladores.

## Biblioteca y lanzamiento

```mermaid
flowchart LR
  F["Carpetas<br/>(también USB)"] --> S["scanFolders<br/>library.js"]
  S --> I["identifyFile / identifyDir<br/>detect.js"]
  I --> M["mergeLibrary<br/>conserva favoritos, horas y portadas"]
  M --> G[("nexo.json")]
  G --> P["Jugar"]
  P --> R["resolveEmulator<br/>¿hay BIOS? ¿está instalado?"]
  R --> B["buildLaunch<br/>{rom} {core}"]
  B --> X(["Emulador"])
```

- **Detección:** se lee la cabecera del archivo (ISO 9660 y `SYSTEM.CNF`, BIN/CUE, cabeceras de GameCube y Wii, RVZ, WBFS, `PARAM.SFO` de PS3/PS4), no solo la extensión, y se sacan el título y el código del juego.
- **Sin BIOS:** si DuckStation o PCSX2 no tienen BIOS, `resolveEmulator` usa RetroArch con PCSX ReARMed o Play!.
- **USB:** los juegos de una carpeta desconectada se marcan como no disponibles y conservan sus datos. Al volver, `relocate` los encuentra aunque cambie la letra de la unidad.

## Archivos

| Archivo | Qué hace |
|---|---|
| `main.js` | Proceso principal: ventana, diálogos, IPC, arranque de la instalación y lanzamiento de emuladores. |
| `preload.js` | Puente seguro entre la interfaz y el proceso principal. |
| `renderer/` | Interfaz (HTML, CSS y JavaScript sin frameworks). |
| `src/systems.js` | Lista de consolas y emuladores. Para añadir una consola, se empieza por aquí. |
| `src/detect.js` | Qué consola es cada archivo o carpeta. |
| `src/library.js` | Escaneo, configuración, lanzamiento y autodetección de emuladores instalados. |
| `src/installer.js` | Instalación automática, firmware de PS3, Rosetta, Visual C++ y las comprobaciones. |
| `src/testcontent.js` | Programas de prueba diminutos para comprobar cada emulador (no son juegos). |
| `scripts/bundle-emulators.js` | Descarga los archivos oficiales que van dentro de cada versión (`vendor/emuladores/<sistema>`, no se guarda en git). |
| `vendor/7zip/` | 7-Zip para descomprimir en Mac y Windows. |
| `build/icon.png` | Icono de la app. |
| `test/` | Pruebas: detección, USB, instalador y pruebas completas con los emuladores reales (`e2e.js`, `e2e-offline.js`). |

Los datos del usuario se guardan en `nexo.json`, en la carpeta de datos de la app (`~/Library/Application Support/Nexo` en Mac, `%APPDATA%\Nexo` en Windows).

## Ideas para seguir

- Descargar portadas automáticamente (por ejemplo, de una base de datos libre por el código del juego).
- Navegar con mando (modo «Big Picture»).
- Ajustes distintos para cada juego.
- Listas `.m3u` para juegos de varios discos.
