# Política de seguridad

## Versiones con soporte
| Versión | Soporte |
|---|---|
| 0.4.x | ✅ |
| < 0.4 | ❌ (actualiza a la última versión) |

## Informar de una vulnerabilidad
**No abras una incidencia pública.** Usa *Security › Report a vulnerability* en este repositorio (aviso privado de GitHub). Incluye los pasos para reproducirla y su impacto. Intentaremos responder en un plazo de 7 días.

## Cómo protege Nexo tu ordenador
- **Sin cuentas, anuncios ni telemetría.** Nexo no envía datos sobre ti ni sobre tus juegos a ningún sitio.
- Los emuladores incluidos son los **archivos oficiales sin modificar**; cada versión se prepara con `scripts/bundle-emulators.js`, que los descarga de su fuente oficial.
- Nexo solo se conecta a internet para descargar lo que no puede ir dentro, o lo que pidas actualizar, y siempre de su fuente oficial: GitHub (versiones oficiales de PCSX2, PPSSPP, RPCS3, shadPS4 y DuckStation), buildbot.libretro.com (RetroArch y sus núcleos), dolphin-emu.org, Microsoft (Visual C++) y Sony (firmware de PS3). Todo por HTTPS, salvo la lista de versiones del firmware de PS3, que Sony solo sirve por HTTP; el archivo del firmware lo comprueba RPCS3 antes de instalarlo.
- Los emuladores se instalan en la carpeta de datos de Nexo, sin tocar el resto del sistema. Solo Rosetta (Mac) y Visual C++ (Windows) se instalan en el sistema, y siempre con el permiso del usuario.
- La interfaz no tiene acceso directo al sistema: todo pasa por un puente limitado (`preload.js`) con `contextIsolation` activado.
- `.gitignore` excluye los emuladores descargados y las versiones compiladas.
