// Arnés de prueba: abre Nexo con una biblioteca de ejemplo y guarda capturas.
const { app, BrowserWindow } = require('electron');
const path = require('path'); const fs = require('fs');
const ud = process.env.NEXO_UD; const out = process.env.NEXO_OUT;
app.setPath('userData', ud);
require('../main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  await wait(1500);
  const w = BrowserWindow.getAllWindows()[0];
  const js = s => w.webContents.executeJavaScript(s);
  const snap = async n => { const img = await w.webContents.capturePage(); fs.writeFileSync(path.join(out, n), img.toPNG()); };
  await js(`nexo.rescan().then(s=>{S=s;render();})`); await wait(800);
  await snap('1-biblioteca.png');
  await js(`document.querySelector('.card').click()`); await wait(300);
  await js(`play(document.querySelector('.card').dataset.id)`); await wait(500);
  await snap('2-detalle.png');
  await js(`document.querySelector('[data-view=emulators]').click()`); await wait(300);
  await snap('3-emuladores.png');
  await js(`view={kind:'library',filter:'all'};S.games=[];render()`); await wait(300);
  await snap('4-vacia.png');
  console.log(await js(`JSON.stringify(window.__errs||[])`));
  app.exit(0);
});
