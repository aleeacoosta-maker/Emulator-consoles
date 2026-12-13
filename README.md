<h1 align="center">Nexo</h1>

<p align="center">
  <img src="docs/img/banner.png" alt="Nexo — lanzador de juegos plug and play" width="100%">
</p>

<p align="center">
  <a href="https://github.com/aleeacoosta-maker/Emulator-consoles/actions/workflows/tests.yml"><img src="https://github.com/aleeacoosta-maker/Emulator-consoles/actions/workflows/tests.yml/badge.svg" alt="Pruebas"></a>
  <a href="https://github.com/aleeacoosta-maker/Emulator-consoles/releases/latest"><img src="https://img.shields.io/github/v/release/aleeacoosta-maker/Emulator-consoles?label=descargar&color=4f7cff" alt="Última versión"></a>
  <img src="https://img.shields.io/badge/plataformas-macOS%20%7C%20Windows-0e7490" alt="macOS y Windows">
  <img src="https://img.shields.io/badge/emuladores-incluidos%20(sin%20internet)-22c55e" alt="Emuladores incluidos">
  <img src="https://img.shields.io/badge/consolas-14-a855f7" alt="14 consolas">
  <a href="LICENSE"><img src="https://img.shields.io/badge/licencia-MIT-green" alt="Licencia MIT"></a>
</p>

<p align="center">
  <b>Descárgalo, ábrelo y a jugar.</b> Lanzador de juegos de escritorio con los emuladores dentro:<br>
  los instala sin internet, los configura y comprueba que cada uno funciona antes de que juegues.
</p>

<p align="center">
  <a href="#-descarga-e-instalación">Descarga</a> ·
  <a href="#-funciones">Funciones</a> ·
  <a href="#-consolas">Consolas</a> ·
  <a href="#-capturas">Capturas</a> ·
  <a href="#-solución-de-problemas">Problemas</a> ·
  <a href="docs/ARQUITECTURA.md">Arquitectura</a> ·
  <a href="CONTRIBUTING.md">Contribuir</a>
</p>

---

## ⚡ Descarga e instalación

Descarga la última versión en **[Releases](https://github.com/aleeacoosta-maker/Emulator-consoles/releases/latest)**. Solo necesitas **un archivo**:

| Ordenador | Archivo |
|---|---|
| 🍎 Mac con chip Apple (M1, M2, M3, M4…) | `Nexo-…-Mac-arm64.dmg` |
| 🍎 Mac con procesador Intel | `Nexo-…-Mac-x64.dmg` |
| 🪟 Windows 10 u 11 (64 bits) | `Nexo-…-Windows-x64.zip` |

¿No sabes qué Mac tienes? Menú  › *Acerca de este Mac*: si pone «Chip Apple M…» es el primero; si pone «Procesador Intel», el segundo.

### 🍎 macOS

1. Abre el `.dmg` y arrastra **Nexo** a la carpeta **Aplicaciones**.
2. Ábrelo. La primera vez macOS dirá que no puede comprobar el desarrollador: ve a *Ajustes del Sistema › Privacidad y seguridad* y pulsa **Abrir igualmente** (solo una vez).
3. Nexo instala y comprueba los emuladores solo. Listo.

### 🪟 Windows

1. Descomprime el `.zip` donde quieras (por ejemplo en *Documentos*) y entra en la carpeta **Nexo**.
2. Abre **Nexo.exe**. Si sale «Windows protegió su PC», pulsa *Más información › Ejecutar de todas formas*.
3. Nexo instala y comprueba los emuladores solo (si a tu Windows le falta Visual C++ de Microsoft, va incluido y Windows pedirá permiso una vez para instalarlo). Listo.

> Los pasos con más detalle están en `Nexo-…-LEEME.txt`, también en [Releases](https://github.com/aleeacoosta-maker/Emulator-consoles/releases/latest).

### Requisitos

| | Mínimo | Recomendado |
|---|---|---|
| Sistema | macOS 13 Ventura · Windows 10 (64 bits) | macOS 15 o Windows 11 (necesarios para PS3 en Mac: RPCS3 pide macOS 15) |
| RAM | 8 GB | 16 GB (PS3 y PS4) |
| Disco | 3 GB libres | SSD; los juegos pueden estar en una memoria USB o un disco externo |
| Internet | No hace falta | Solo para lo que no puede ir dentro (ver [Primer arranque](#-primer-arranque)) |
| Juegos | Tus propias copias | — |

---

## ✨ Funciones

| | |
|---|---|
| 📦 **Plug and play** | Los emuladores vienen **dentro de Nexo** (archivos oficiales, sin modificar). Se instalan **sin internet** la primera vez que lo abres. |
| ✅ **Comprobado de verdad** | Abre cada emulador con un pequeño programa de prueba y verifica que emula. Al final ves ✓, ✕ o ! en cada cosa. |
| 🔎 **Reconoce cada juego** | Lee la cabecera del archivo (ISO 9660, BIN/CUE, GameCube/Wii, RVZ, WBFS, PARAM.SFO), no solo la extensión, y saca título y código. |
| 🕹️ **El emulador adecuado** | Cada juego se abre con su emulador y su núcleo, sin configurar nada. |
| 🧩 **PS1 y PS2 sin BIOS** | Mientras no tengas la BIOS de tu consola, abre esos juegos con núcleos que no la necesitan. Cuando la pongas, cambia solo. |
| 💾 **Juegos en una memoria USB** | Nunca se copian: se leen desde donde estén. Si quitas la memoria, se quedan en gris; al conectarla vuelven solos (aunque cambie la letra). |
| 🌐 **Lo que falta, cuando haya internet** | Lo que no puede ir dentro se marca con **!** y Nexo lo completa solo la próxima vez que se abra con conexión. |
| ⭐ **Tu biblioteca** | Favoritos, recientes, buscador (`Ctrl/Cmd + F`), orden por horas jugadas, portadas propias y renombrar. |
| 🔁 **Usa tus emuladores** | Si ya tienes alguno en *Aplicaciones* o *Archivos de programa*, Nexo lo encuentra y usa el tuyo. |
| ⬆️ **Actualizar con un clic** | *Emuladores › Actualizar todos (internet)* descarga de cada web oficial la versión más nueva. |
| 🔐 **Sin cuentas ni telemetría** | No hay registro, anuncios ni datos que salgan de tu ordenador. |
| 🪶 **Ligero** | Nexo solo abre el emulador y se aparta: no le quita rendimiento al juego. |

---

## 🎮 Consolas

| Consola | Emulador | Formatos | Necesita |
|---|---|---|---|
| NES, SNES, N64, Game Boy/Color, GBA, Mega Drive | RetroArch | .nes .sfc .smc .n64 .z64 .gb .gbc .gba .md .gen .bin | — (los núcleos van dentro) |
| PS1 | DuckStation (sin BIOS: RetroArch + PCSX ReARMed) | .cue/.bin .iso .chd | BIOS de tu PS1 para la mejor compatibilidad; sin ella funciona con PCSX ReARMed |
| PS2 | PCSX2 (sin BIOS: RetroArch + Play!) | .iso .chd | BIOS de tu PS2 para la mejor compatibilidad; sin ella funciona con Play! (menos compatible) |
| PSP | PPSSPP | .iso .cso .pbp | — |
| GameCube / Wii | Dolphin | .iso .gcm .rvz .wia .gcz .wbfs | — |
| PS3 | RPCS3 | carpeta del juego (PS3_GAME o USRDIR), .iso | Firmware oficial de PS3 (Nexo lo descarga de Sony y lo instala) |
| PS4 (experimental) | shadPS4 | carpeta con eboot.bin y sce_sys | Según el juego, módulos de tu PS4 |

<details>
<summary><b>PS1 y PS2 sin BIOS</b></summary>

DuckStation y PCSX2 son los emuladores más compatibles, pero necesitan la BIOS volcada de tu propia consola. Mientras no la tengan, Nexo abre esos juegos con RetroArch usando núcleos que traen una BIOS libre: **PCSX ReARMed** (PS1) y **Play!** (PS2). En cuanto pongas la BIOS en la carpeta del emulador, Nexo vuelve a usar DuckStation o PCSX2 solo. En *Emuladores* puedes forzar uno u otro.
</details>

<details>
<summary><b>Consejos para que los juegos vayan fluidos</b></summary>

La fluidez depende del ordenador y de la configuración de cada emulador.

- **Todos:** usa el renderizador **Vulkan** si tu tarjeta gráfica lo soporta. Es el más rápido en DuckStation, PCSX2, PPSSPP, Dolphin, RPCS3 y shadPS4.
- **PS1 (DuckStation) y PSP (PPSSPP):** van bien en casi cualquier ordenador. Puedes subir la resolución interna sin miedo.
- **PS2 (PCSX2) y GameCube/Wii (Dolphin):** con una gráfica integrada, deja la resolución interna en nativa o x2. En Dolphin, activa la compilación de shaders asíncrona (*ubershaders*) para evitar tirones.
- **PS3 (RPCS3):** necesita un procesador potente (6 núcleos o más). La primera partida va a tirones mientras compila los shaders y luego mejora. Mira la lista de compatibilidad en rpcs3.net.
- **PS4 (shadPS4):** experimental; consulta su lista de compatibilidad antes de probar un juego.
- **Juegos en USB:** usa un puerto USB 3.0 o superior. Con PS3 y PS4 se nota mucho la diferencia entre una memoria lenta y un SSD externo.
- En *Argumentos* de cada emulador puedes añadir `-fullscreen` (DuckStation, PCSX2) o `--fullscreen` (PPSSPP) para abrir directamente a pantalla completa. `{rom}` es el juego y `{core}` el núcleo de RetroArch.
</details>

---

## 📸 Capturas

<p align="center"><img src="docs/img/biblioteca.jpg" alt="Biblioteca de Nexo con juegos de varias consolas" width="100%"></p>

| Primera vez: instala y comprueba los emuladores | ¡Todo listo para jugar! |
|---|---|
| <img src="docs/img/preparando.jpg" alt="Pantalla Preparando Nexo instalando los emuladores sin internet"> | <img src="docs/img/listo.jpg" alt="Todos los emuladores instalados y comprobados"> |

| Ficha del juego | Memoria USB desconectada |
|---|---|
| <img src="docs/img/detalle.jpg" alt="Ficha de un juego de PS2 con el emulador que lo abrirá"> | <img src="docs/img/usb.jpg" alt="Juegos en gris al quitar la memoria USB"> |

<p align="center"><img src="docs/img/emuladores.jpg" alt="Panel de instalación automática en Emuladores" width="100%"></p>

> Los juegos de las capturas son archivos de ejemplo generados para las pruebas, no juegos reales.

---

## 🚀 Primer arranque

1. Abre Nexo. Aparece **Preparando Nexo** y, sin internet, instala RetroArch (con sus 8 núcleos), PCSX2, PPSSPP, Dolphin, RPCS3 y shadPS4. Puedes seguir usando Nexo mientras tanto (*Seguir en segundo plano*).
2. Comprueba cada emulador y te enseña ✓ en lo que funciona. Si algo necesita internet, sale con **!**.
3. Ve a **Carpetas › Añadir carpeta…** y elige donde tienes tus juegos (puede ser una memoria USB).
4. Doble clic en un juego (o ▶ **Jugar**).

Tres cosas **no pueden ir dentro** de Nexo. Si hay internet se instalan en ese momento; si no, quedan con **!** y se completan solas la próxima vez que abras Nexo con conexión:

| Pendiente | Por qué | Mientras tanto |
|---|---|---|
| **Firmware de PS3** | Es de Sony: se descarga de sus servidores y se instala en RPCS3 | Los juegos de PS3 avisan de que falta |
| **DuckStation** | Su licencia no permite repartirlo dentro de otro programa | PS1 funciona igual con PCSX ReARMed |
| **Rosetta** (Mac con chip Apple) | Es de Apple; la instala macOS (pide la contraseña del Mac) | PS2 funciona con Play! |

---

## 🛠 Solución de problemas

| Problema | Solución |
|---|---|
| «No se puede abrir Nexo porque no se puede verificar el desarrollador» | *Ajustes del Sistema › Privacidad y seguridad › Abrir igualmente* (solo la primera vez). |
| «Windows protegió su PC» | *Más información › Ejecutar de todas formas*. |
| Algo sale con **!** | Le falta internet. Abre Nexo con conexión y se completa solo, o pulsa *Emuladores › Instalar lo que falte*. |
| Algo sale con **✕** | *Emuladores › Comprobar que todo funciona*. Si sigue igual, pulsa *Instalar lo que falte* y vuelve a comprobar. |
| Un juego de PS3 dice que falta el firmware | Abre Nexo con internet: lo descarga de Sony y lo instala en RPCS3. |
| PS3 sale con ✕ en un Mac con macOS 13 o 14 | RPCS3 necesita macOS 15 o posterior. El resto de consolas funcionan desde macOS 13. |
| Un juego de PS1/PS2 no arranca sin BIOS | Pon la BIOS volcada de tu consola en la carpeta de DuckStation o PCSX2: Nexo la usará solo. |
| No aparece un juego | Comprueba que la carpeta está en *Carpetas* y que el formato está en la tabla de [Consolas](#-consolas). |
| Los juegos de la memoria USB salen en gris | Está desconectada. Al volver a conectarla aparecen solos en unos segundos. |
| Quiero usar un emulador que ya tengo | *Emuladores › Buscar automáticamente en una carpeta…* o *Buscar…* en cada uno (en Mac puedes elegir la `.app`). |

Los datos se guardan en `nexo.json`: `~/Library/Application Support/Nexo` (macOS) o `%APPDATA%\Nexo` (Windows). Si nada de esto lo arregla, [abre una incidencia](https://github.com/aleeacoosta-maker/Emulator-consoles/issues/new/choose).

---

## 🔐 Privacidad y legal

- **Nexo no incluye juegos, BIOS ni claves.** Usa solo copias de juegos que tengas legalmente.
- Sin cuentas, anuncios ni telemetría. Nexo solo se conecta a internet para descargar, de su **fuente oficial**, lo que no puede ir dentro (o lo que pidas actualizar). Más detalles en [SECURITY.md](SECURITY.md).
- Los emuladores incluidos son software libre y se reparten tal cual, con su licencia: RetroArch y sus núcleos (GPL), PCSX2 (GPL 3), PPSSPP (GPL 2), Dolphin (GPL 2), RPCS3 (GPL 2), shadPS4 (GPL 2) y 7-Zip (LGPL). La lista completa, con el enlace al código fuente de cada uno, está en `LICENCIAS.txt` dentro de la app.
- Algunos núcleos de RetroArch (por ejemplo snes9x) solo permiten uso **no comercial**: Nexo es gratuito y no se puede vender.

---

## 🧪 Desarrollo

Necesitas Node.js 20 o superior (en Mac: `brew install node`).

```bash
npm install               # también descarga Electron
npm start                 # abrir la app
npm test                  # pruebas (antes genera los ejemplos: ver abajo)
npm run bundle            # descarga los emuladores que van dentro (vendor/emuladores, ~400 MB por sistema)
npm run dist:mac          # .dmg para Mac con chip Apple y con Intel, con los emuladores dentro (firma ad-hoc)
npm run dist:win          # instalador y portable para Windows, con los emuladores dentro
```

```bash
pip install pycdlib && python3 test/make_fixtures.py /tmp/nexo-fx   # juegos de ejemplo
node test/detect.test.js /tmp/nexo-fx    # detección de consolas
node test/usb.test.js /tmp/nexo-fx       # memoria USB
node test/installer.test.js              # instalación y comprobaciones
# Mac, con los emuladores reales: test/e2e.js (biblioteca) y test/e2e-offline.js (instalación desde cero sin internet)
```

Las pruebas se ejecutan automáticamente en cada *push* con GitHub Actions. Consulta [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md) y [CONTRIBUTING.md](CONTRIBUTING.md).

## 📄 Licencia

[MIT](LICENSE). Los emuladores incluidos conservan su propia licencia. Proyecto personal sin relación con Sony, Nintendo, Sega ni Microsoft.
