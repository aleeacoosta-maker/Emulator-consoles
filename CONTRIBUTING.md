# Cómo contribuir

¡Gracias por querer mejorar Nexo! Estas son las pautas básicas.

## Preparar el entorno
Necesitas Node.js 20 o superior y Python 3 (solo para generar los juegos de ejemplo de las pruebas).

```bash
git clone https://github.com/aleeacoosta-maker/Emulator-consoles.git && cd Emulator-consoles
npm install          # también descarga Electron
npm start            # abre Nexo
```

`npm start` no necesita los emuladores que van dentro: si no están, Nexo los descarga de su web oficial. Para compilar una versión con los emuladores dentro, primero `npm run bundle`.

## Antes de abrir un pull request
1. Crea una rama: `git checkout -b mejora/descripcion-corta`.
2. Ejecuta las pruebas (no necesitan emuladores, juegos ni internet):
   ```bash
   pip install pycdlib && python3 test/make_fixtures.py /tmp/nexo-fx
   node test/detect.test.js /tmp/nexo-fx && node test/usb.test.js /tmp/nexo-fx && node test/installer.test.js
   ```
3. Si cambias la instalación automática y tienes un Mac, prueba también `test/e2e-offline.js` (instrucciones dentro del archivo).
4. Si añades una función, añade también su prueba en `test/`.
5. Describe en el PR qué cambia y cómo lo has probado.

## Estilo
- JavaScript sin dependencias nuevas salvo que sean imprescindibles. Sangría de 2 espacios.
- Textos de la interfaz en español, claros y sin tecnicismos: el usuario no tiene por qué saber qué es un núcleo o una BIOS.
- Los errores que ve el usuario deben decir **qué** ha fallado y **cómo** arreglarlo.
- **Nunca** añadas juegos, BIOS, firmware ni claves al repositorio, ni enlaces para conseguirlos.
- Los emuladores se descargan solo de su **fuente oficial**. No se incluye ninguno cuya licencia no permita repartirlo.

## Añadir una consola
Empieza por `src/systems.js` (consola, extensiones y emulador), sigue por `src/detect.js` si hace falta leer la cabecera, y añade un caso a `test/make_fixtures.py` y `test/detect.test.js`. Más detalles en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

## Informar de errores
Usa las [plantillas de incidencias](https://github.com/aleeacoosta-maker/Emulator-consoles/issues/new/choose) e incluye tu sistema, la versión de Nexo y la consola y el emulador afectados. Quita antes cualquier dato personal (por ejemplo, tu nombre de usuario en las rutas).

Al participar aceptas el [código de conducta](CODE_OF_CONDUCT.md).
