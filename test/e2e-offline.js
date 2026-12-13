// Prueba «plug and play» en la app real (Mac), desde cero, como en un ordenador nuevo.
// Fase 1 (FASE=1, sin internet): instala todo lo que va dentro de Nexo, deja pendiente lo demás y lo comprueba.
// Fase 2 (FASE=2, con internet, mismo E): al volver a abrir Nexo completa lo pendiente sin abrir la pantalla.
// Uso: E=/carpeta/vacía HOME=$E/home NEXO_SIN_INTERNET=1 FASE=1 NEXO_MAIN=$PWD/main.js npx electron test/e2e-offline.js
//      E=/misma/carpeta HOME=$E/home FASE=2 NEXO_MAIN=$PWD/main.js npx electron test/e2e-offline.js
const { app, BrowserWindow } = require('electron');
const path = require('path'); const fs = require('fs');
const E = process.env.E; const FASE = process.env.FASE;
app.setPath('userData', E + '/ud');
process.env.NEXO_SIN_AUTODETECCION = '1'; // que no use los emuladores que ya hay en Aplicaciones
fs.mkdirSync(E + '/ud', { recursive: true }); fs.mkdirSync(E + '/shots', { recursive: true });
require(process.env.NEXO_MAIN);

const wait = ms => new Promise(r => setTimeout(r, ms));
const T0 = Date.now(); const secs = () => `[${((Date.now() - T0) / 1000).toFixed(0)} s]`;
const results = []; const check = (name, ok, extra = '') => { results.push(ok); console.log(`${secs()} ${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`); };
const saved = () => JSON.parse(fs.readFileSync(E + '/ud/nexo.json', 'utf8'));
const PENDIENTES = ['duckstation', 'ps3fw'];

app.whenReady().then(async () => {
  await wait(1500);
  const w = BrowserWindow.getAllWindows()[0]; const errs = [];
  w.webContents.on('console-message', e => { if (e.level === 'error') errs.push(e.message); });
  const js = s => w.webContents.executeJavaScript(s);
  const snap = async n => fs.writeFileSync(path.join(E, 'shots', n), (await w.webContents.capturePage()).toPNG());
  const ui = () => js(`(() => { const box = document.querySelector('#setup'); return SU && { running: SU.running, phase: SU.phase, ok: SU.ok, steps: SU.steps, checks: SU.checks, quiet: SU.quiet,
      visible: !box.classList.contains('hidden'), title: document.querySelector('#setup-title')?.textContent, warns: document.querySelectorAll('.su-item.warn').length,
      pill: !document.querySelector('#setup-pill').classList.contains('hidden') }; })()`);
  const toast = () => js(`(() => { const t = document.querySelector('#toast'); return t.classList.contains('hidden') ? '' : t.textContent; })()`);

  if (FASE === '1') {
    let first = null, u = null; const t0 = Date.now();
    while (Date.now() - t0 < 10 * 60 * 1000) {
      u = await ui(); if (u && !first) { first = u; await snap('1-instalando.png'); }
      if (u && !u.running && u.phase === 'done') break;
      await wait(250);
    }
    check('la pantalla de preparación se abre sola', first?.visible && first.title === 'Preparando Nexo', first?.title);
    const incl = u.steps.filter(s => !PENDIENTES.includes(s.id) && s.id !== 'rosetta');
    check('instala sin internet todo lo que va dentro', incl.length === 7 && incl.every(s => s.status === 'ok' && /instalad/i.test(s.detail)), incl.map(s => `${s.id}: ${s.detail}`).join(' | '));
    check('no descarga nada', fs.readdirSync(E + '/ud/emuladores/_descargas').length === 0);
    const pend = u.steps.filter(s => PENDIENTES.includes(s.id));
    check('DuckStation y el firmware de PS3 quedan pendientes (no como fallo)', pend.length === 2 && pend.every(s => s.status === 'warn'), pend.map(s => `${s.id}: ${s.status}`).join(' | '));
    const bad = u.checks.filter(c => c.status === 'error'), warn = u.checks.filter(c => c.status === 'warn');
    check('comprobación: nada falla', u.checks.length === 15 && bad.length === 0, bad.map(c => `${c.name}: ${c.detail}`).join(' | '));
    check('13 funcionan y 2 quedan pendientes de internet', u.checks.filter(c => c.status === 'ok').length === 13 && warn.map(c => c.id).sort().join() === 'ps1-bios,ps3-fw', warn.map(c => c.id).join());
    check('pantalla final «¡Listo para jugar!» con los pendientes marcados', u.visible && u.title === '¡Listo para jugar!' && u.warns === 4, `${u.title} · ${u.warns} marcados`);
    await snap('2-listo-sin-internet.png');
    await wait(400);
    const s = saved().setup;
    check('se guarda como preparado, con lo pendiente', s?.done === true && s.ok === true && s.pending.sort().join() === 'ps1-bios,ps3-fw' && s.pendingSteps.length === 2, JSON.stringify(s?.pending));
    const st = await js('nexo.state()');
    check('emuladores configurados dentro de Nexo', ['retroarch', 'pcsx2', 'ppsspp', 'dolphin', 'rpcs3', 'shadps4'].every(k => st.emulators[k].ok && st.emulators[k].path.startsWith(E + '/ud/emuladores/')));
    await js(`document.querySelector('#su-close').click()`); await wait(300);
    await js(`view = { kind: 'emulators' }; render();`); await wait(400);
    const panel = await js(`document.querySelector('#content .panel').textContent`);
    check('Emuladores explica lo pendiente', /2 pendientes de internet/.test(panel) && /Sony/.test(panel), panel.replace(/\s+/g, ' ').slice(0, 160));
    await snap('3-emuladores.png');
  } else {
    // Fase 2: al abrir con internet, completa lo pendiente en segundo plano
    let sawQuiet = false, opened = false, t = '';
    for (let i = 0; i < 2400 && !/Listo: ya está/.test(t); i++) {
      const u = await ui();
      if (u?.running && u.quiet) sawQuiet = true;
      if (u?.visible) opened = true;
      t = await toast(); await wait(250);
    }
    check('completa lo pendiente en segundo plano', sawQuiet);
    check('sin abrir la pantalla de preparación', !opened);
    check('avisa al terminar', /Listo: ya está instalado también/.test(t), t);
    await wait(400);
    const s = saved().setup;
    check('ya no queda nada pendiente y todo funciona', s.pending.length === 0 && s.pendingSteps.length === 0 && s.checks.length === 15 && s.checks.every(c => c.status === 'ok'), s.checks.filter(c => c.status !== 'ok').map(c => `${c.name}: ${c.detail}`).join(' | '));
    const st = await js('nexo.state()');
    check('DuckStation instalado dentro de Nexo', st.emulators.duckstation.ok && st.emulators.duckstation.path.startsWith(E + '/ud/emuladores/duckstation/'));
    await js(`view = { kind: 'emulators' }; render();`); await wait(400);
    check('Emuladores muestra «Todo funciona»', /Todo funciona/.test(await js(`document.querySelector('#content .panel h3').textContent`)));
  }
  check('sin errores en la consola', errs.length === 0, errs.join(' | '));
  const n = results.filter(Boolean).length;
  console.log(`\nFase ${FASE}: ${n}/${results.length} comprobaciones correctas`);
  app.exit(n === results.length ? 0 : 1);
});
