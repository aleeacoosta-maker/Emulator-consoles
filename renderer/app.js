/* global nexo */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const collator = new Intl.Collator('es', { sensitivity: 'base', numeric: true });
let S = null;                       // estado que manda el proceso principal
let view = { kind: 'library', filter: 'all' };
let selected = null;
let lastError = null;

// ---------- utilidades ----------
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const f = c => Math.max(0, Math.min(255, Math.round(c + amt * 255)));
  return `rgb(${f(n >> 16)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
}
function fmtSize(b) {
  if (!b) return '—';
  const u = ['B', 'KB', 'MB', 'GB']; let i = 0;
  while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
  return `${b.toFixed(i > 1 ? 1 : 0)} ${u[i]}`;
}
function fmtTime(s) {
  if (!s) return 'Nunca';
  const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
  return h ? `${h} h ${m} min` : `${m} min`;
}
function fmtDate(t) { return t ? new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Nunca'; }
function applyColors(root) {
  root.querySelectorAll('[data-bg]').forEach(el => { const c = el.dataset.bg; el.style.background = `linear-gradient(155deg, ${shade(c, 0.1)} 0%, ${c} 45%, ${shade(c, -0.25)} 100%)`; });
  root.querySelectorAll('[data-sw]').forEach(el => { el.style.background = el.dataset.sw; });
}
let toastTimer;
function toast(msg, bad = false) {
  const t = $('#toast');
  t.textContent = msg; t.className = 'toast' + (bad ? ' bad' : '');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), bad ? 6000 : 3000);
}
const set = s => { if (s) S = s; render(); };

// ---------- barra lateral ----------
function renderNav() {
  const counts = {};
  for (const g of S.games) counts[g.system] = (counts[g.system] || 0) + 1;
  const favs = S.games.filter(g => g.favorite).length;
  const recent = S.games.filter(g => g.lastPlayed).length;
  const item = (filter, label, count, extra = '') =>
    `<button class="navbtn ${view.kind === 'library' && view.filter === filter ? 'active' : ''}" data-filter="${filter}">${extra}${label}<span class="count">${count}</span></button>`;
  let html = item('all', '<span class="ico">▦</span> Todos', S.games.length) + item('fav', '<span class="ico">★</span> Favoritos', favs) + item('recent', '<span class="ico">◷</span> Recientes', recent);
  const groups = {};
  for (const [id, s] of Object.entries(S.systems)) if (counts[id]) (groups[s.group] ||= []).push([id, s]);
  for (const [grp, list] of Object.entries(groups)) {
    html += `<div class="navgroup">${esc(grp)}</div>`;
    for (const [id, s] of list) html += item(id, `${esc(s.name)}${s.experimental ? '<span class="tag-exp">beta</span>' : ''}`, counts[id], `<span class="swatch" data-sw="${s.color}"></span>`);
  }
  $('#nav').innerHTML = html;
  applyColors($('#nav'));
  document.querySelectorAll('.sidebar-foot .navbtn').forEach(b => b.classList.toggle('active', view.kind === b.dataset.view));
  const used = new Set(S.games.map(g => S.systems[g.system]?.using.emu));
  const missing = [...used].some(e => e && !S.emulators[e].ok) || !!S.setup?.checks?.some(c => c.status === 'error');
  $('#emu-warn').classList.toggle('hidden', !missing);
}

// ---------- biblioteca ----------
function coverHtml(g) {
  const s = S.systems[g.system];
  if (g.cover) return `<img src="cover://${g.id}/?v=${encodeURIComponent(g.cover)}" alt="" decoding="async">`;
  const len = s.name.length <= 4 ? 's' : s.name.length <= 8 ? 'm' : 'l';
  return `<div class="gen" data-bg="${s.color}"><div class="consola len-${len}">${esc(s.name)}</div><div class="gtitle">${esc(g.title)}</div></div>`;
}

function visibleGames() {
  const q = $('#search').value.trim().toLowerCase();
  let list = S.games.filter(g => {
    if (view.filter === 'fav' && !g.favorite) return false;
    if (view.filter === 'recent' && !g.lastPlayed) return false;
    if (!['all', 'fav', 'recent'].includes(view.filter) && g.system !== view.filter) return false;
    return !q || g.title.toLowerCase().includes(q) || (g.serial || '').toLowerCase().includes(q) || g.fileName.toLowerCase().includes(q);
  });
  const sort = view.filter === 'recent' ? 'recent' : $('#sort').value;
  const by = {
    title: (a, b) => collator.compare(a.title, b.title),
    recent: (a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0),
    added: (a, b) => (b.added || 0) - (a.added || 0),
    time: (a, b) => (b.playTime || 0) - (a.playTime || 0),
  }[sort];
  return list.sort(by);
}

function renderLibrary() {
  const titles = { all: 'Biblioteca', fav: 'Favoritos', recent: 'Jugados recientemente' };
  $('#view-title').textContent = titles[view.filter] || S.systems[view.filter]?.full || 'Biblioteca';
  $('#library-tools').classList.remove('hidden');
  const c = $('#content');
  if (!S.games.length) {
    grid.list = null;
    c.innerHTML = `<div class="empty">
      <h2>Tu biblioteca está vacía</h2>
      <p>Añade la carpeta donde guardas tus juegos (en el ordenador o en una memoria USB) y Nexo detectará de qué consola es cada uno: ISOs de PS1, PS2, PSP, GameCube y Wii, carpetas de PS3 y PS4, y ROMs retro.</p>
      <div class="row"><button class="btn primary" id="e-folder">Añadir carpeta de juegos</button><button class="btn" id="e-emu">Configurar emuladores</button></div>
      <p class="legal">Nexo no incluye juegos, BIOS ni claves. Los emuladores van dentro tal como los publican sus autores (software libre); el firmware de PS3 se descarga de Sony. Usa solo copias de juegos que tengas legalmente.</p></div>`;
    $('#e-folder').onclick = addFolder;
    $('#e-emu').onclick = () => { view = { kind: 'emulators' }; render(); };
    return;
  }
  const list = visibleGames();
  if (!list.length) { grid.list = null; c.innerHTML = `<div class="empty"><h2>No hay juegos aquí</h2><p>Prueba con otra búsqueda o categoría.</p></div>`; return; }
  if (!grid.list) { c.innerHTML = '<div class="vwrap"><div class="grid"></div></div>'; }
  grid.list = list;
  grid.key = null;
  layoutGrid();
}

// ---------- rejilla virtual: solo se dibujan los juegos visibles ----------
const GAP = 22, MIN_W = 160, META_H = 48, BUFFER_ROWS = 2;
const grid = { list: null, cols: 1, rowH: 0, cardW: 0, key: null };

function cardHtml(g) {
  return `<div class="card ${g.id === selected ? 'selected' : ''} ${g.offline ? 'offline' : ''}" data-id="${g.id}">
      <div class="cover">${coverHtml(g)}
        ${g.favorite ? '<span class="fav">★</span>' : ''}
        ${S.running.includes(g.id) ? '<span class="live">JUGANDO</span>' : ''}
        ${g.offline ? '<span class="unplug">Desconectado</span>' : `<button class="play" data-play="${g.id}" title="Jugar">▶</button>`}
      </div>
      <div class="meta"><div class="t" title="${esc(g.title)}">${esc(g.title)}</div><div class="s">${esc(S.systems[g.system].name)}${g.serial ? ' · ' + esc(g.serial) : ''}</div></div>
    </div>`;
}

function layoutGrid() {
  if (!grid.list) return;
  const c = $('#content'), wrap = c.querySelector('.vwrap'), el = c.querySelector('.grid');
  if (!wrap) return;
  const width = wrap.clientWidth;
  grid.cols = Math.max(1, Math.floor((width + GAP) / (MIN_W + GAP)));
  grid.cardW = (width - GAP * (grid.cols - 1)) / grid.cols;
  grid.rowH = Math.round(grid.cardW * 4 / 3 + META_H + GAP);
  const rows = Math.ceil(grid.list.length / grid.cols);
  wrap.style.height = `${rows * grid.rowH - GAP}px`;
  el.style.gridTemplateColumns = `repeat(${grid.cols}, 1fr)`;
  el.style.gridAutoRows = `${grid.rowH - GAP}px`;
  grid.key = null;
  drawRows();
}

function drawRows() {
  if (!grid.list) return;
  const c = $('#content'), el = c.querySelector('.grid');
  if (!el) return;
  const top = Math.max(0, c.scrollTop - (c.querySelector('.vwrap').offsetTop - c.offsetTop));
  const first = Math.max(0, Math.floor(top / grid.rowH) - BUFFER_ROWS);
  const last = Math.ceil((top + c.clientHeight) / grid.rowH) + BUFFER_ROWS;
  const key = `${first}:${last}:${grid.cols}`;
  if (key === grid.key) return;
  grid.key = key;
  el.style.transform = `translateY(${first * grid.rowH}px)`;
  el.innerHTML = grid.list.slice(first * grid.cols, last * grid.cols).map(cardHtml).join('');
  applyColors(el);
}

function redrawCards() { grid.key = null; drawRows(); }

let scrollRaf = 0;
$('#content').addEventListener('scroll', () => {
  if (scrollRaf) return;
  scrollRaf = requestAnimationFrame(() => { scrollRaf = 0; drawRows(); });
}, { passive: true });
new ResizeObserver(() => { if (view.kind === 'library') layoutGrid(); }).observe($('#content'));

function renderDetail() {
  const d = $('#detail');
  const g = selected && S.games.find(x => x.id === selected);
  if (!g || view.kind !== 'library') { d.classList.add('hidden'); return; }
  const s = S.systems[g.system];
  const emu = S.emulators[s.using.emu];
  const isRunning = S.running.includes(g.id);
  d.classList.remove('hidden');
  d.innerHTML = `
    <button class="close" id="d-close" title="Cerrar">✕</button>
    <div class="cover">${coverHtml(g)}</div>
    <h2>${esc(g.title)}</h2>
    <div class="sub">${esc(s.full)}${s.experimental ? ' <span class="tag-exp">experimental</span>' : ''}</div>
    <div class="actions">
      <button class="btn primary" id="d-play" ${isRunning || g.offline ? 'disabled' : ''}>${isRunning ? 'Jugando…' : g.offline ? 'No disponible' : '▶  Jugar'}</button>
      <div class="row"><button class="btn small" id="d-fav">${g.favorite ? '★ Quitar favorito' : '☆ Favorito'}</button><button class="btn small" id="d-cover">Portada</button></div>
      <div class="row"><button class="btn small" id="d-rename">Renombrar</button><button class="btn small" id="d-folder">Ver archivo</button></div>
    </div>
    ${s.using.reason === 'nobios' ? `<div class="info">Se abre con ${esc(s.using.name)} porque ${esc(S.emulators[s.emu].name)} no tiene BIOS. Funciona sin ella, aunque algún juego puede fallar. Si añades la BIOS de tu consola a ${esc(S.emulators[s.emu].name)}, Nexo la usará automáticamente.</div>` : ''}
    ${g.offline ? '<div class="info">Este juego está en una memoria USB o un disco que ahora no está conectado. Conéctalo y el juego volverá a estar disponible en unos segundos.</div>' : ''}
    ${lastError && lastError.id === g.id ? `<div class="err">${esc(lastError.message)}${lastError.emulator ? ' <br><br><button class="btn small" id="d-goemu">Ir a Emuladores</button>' : ''}</div>` : ''}
    <dl class="kv">
      <dt>Emulador</dt><dd>${esc(s.using.alt ? s.using.name : emu.name)} ${emu.ok ? '' : '<span class="warn-text">(sin configurar)</span>'}</dd>
      <dt>Código</dt><dd>${esc(g.serial || '—')}</dd>
      <dt>Tamaño</dt><dd>${fmtSize(g.size)}</dd>
      <dt>Jugado</dt><dd>${fmtTime(g.playTime)} · ${g.playCount || 0} veces</dd>
      <dt>Última vez</dt><dd>${fmtDate(g.lastPlayed)}</dd>
      <dt>Archivo</dt><dd>${esc(g.launchPath)}</dd>
    </dl>
    <div class="actions"><button class="btn small danger" id="d-remove">Quitar de la biblioteca</button></div>`;
  applyColors(d);
  $('#d-close').onclick = () => { select(null); };
  $('#d-play').onclick = () => play(g.id);
  $('#d-fav').onclick = async () => set(await nexo.toggleFavorite(g.id));
  $('#d-cover').onclick = async () => set(await nexo.setCover(g.id));
  $('#d-folder').onclick = () => nexo.showInFolder(g.id);
  $('#d-rename').onclick = () => {
    const h = d.querySelector('h2');
    h.innerHTML = `<input class="field w100" id="d-title">`;
    const i = $('#d-title'); i.value = g.title; i.focus(); i.select();
    const done = async ok => { if (ok && i.value.trim()) set(await nexo.rename(g.id, i.value)); else render(); };
    i.onkeydown = e => { if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); };
    i.onblur = () => done(true);
  };
  $('#d-remove').onclick = async () => { selected = null; set(await nexo.removeGame(g.id)); toast('Quitado de la biblioteca. El archivo sigue en tu disco.'); };
  const ge = $('#d-goemu'); if (ge) ge.onclick = () => { view = { kind: 'emulators' }; render(); };
}

function select(id) {
  selected = id; lastError = null;
  document.querySelectorAll('.card.selected').forEach(x => x.classList.remove('selected'));
  const el = document.querySelector(`.card[data-id="${id}"]`); if (el) el.classList.add('selected');
  renderDetail();
}

async function play(id) {
  lastError = null;
  const r = await nexo.launch(id);
  if (r.error) {
    lastError = { id, message: r.error, emulator: r.emulator };
    selected = id; toast(r.error, true); render(); return;
  }
  const g = S.games.find(x => x.id === id);
  toast(`Abriendo ${g.title}…`);
  set(r.state);
}

// ---------- emuladores ----------
function renderEmulators() {
  grid.list = null;
  $('#view-title').textContent = 'Emuladores';
  $('#library-tools').classList.add('hidden');
  const bySystems = {};
  for (const [id, s] of Object.entries(S.systems)) if (id !== 'gcwii') (bySystems[s.emu] ||= []).push(s.name);
  for (const s of Object.values(S.systems)) if (s.alt) (bySystems[s.alt.emu] ||= []).push(`${s.name} sin BIOS`);
  const c = $('#content');
  const su = S.setup || {};
  const fails = (su.checks || []).filter(x => x.status === 'error');
  const waits = (su.checks || []).filter(x => x.status === 'warn');
  const sumStatus = su.running ? ['missing', 'Trabajando…'] : !su.checks ? ['missing', 'Sin comprobar'] : fails.length || su.failedSteps?.length ? ['missing', `${fails.length + (su.failedSteps?.length || 0)} con problemas`] : waits.length ? ['ok', `Funciona · ${waits.length} pendiente${waits.length > 1 ? 's' : ''} de internet`] : ['ok', 'Todo funciona'];
  c.innerHTML = `
    ${su.supported ? `<div class="panel mb18 mw900">
      <h3>Instalación automática <span class="status ${sumStatus[0]}">${sumStatus[1]}</span></h3>
      <div class="systems">Los emuladores vienen dentro de Nexo: se instalan sin internet, se dejan configurados y se comprueba que funcionan abriéndolos con un programa de prueba.${su.at ? ` Última comprobación: ${esc(new Date(su.at).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' }))}${su.checks ? ` (${su.checks.length - fails.length} de ${su.checks.length} bien)` : ''}.` : ''}</div>
      ${[...(su.failedSteps || []).map(f => [f.name, f.detail]), ...fails.map(f => [f.name, f.detail])].map(([n, d]) => `<div class="su-fail"><b>${esc(n)}:</b> ${esc(d)}</div>`).join('')}
      ${waits.map(f => `<div class="su-wait"><b>${esc(f.name)}:</b> ${esc(f.detail)}</div>`).join('')}
      <div class="btnrow">${su.running ? '<button class="btn primary" id="su-show">Ver el progreso</button>' : `
        <button class="btn primary" id="su-check">Comprobar que todo funciona</button>
        <button class="btn" id="su-install">Instalar lo que falte</button>
        <button class="btn" id="su-update" ${S.running.length ? 'disabled title="Cierra el juego antes de actualizar"' : 'title="Descarga de internet la última versión de cada emulador"'}>Actualizar todos (internet)</button>`}</div>
    </div>` : ''}
    <p class="intro">${su.supported ? 'Si prefieres usar emuladores que ya tengas instalados, indica dónde está cada uno o usa <b>Buscar automáticamente</b>.' : 'Nexo no trae emuladores: abre los que tú instales. Descárgalos de su <b>web oficial</b>, indica dónde está cada uno y listo. Si los tienes todos en una carpeta, usa <b>Buscar automáticamente</b>.'}</p>
    <div class="mb18"><button class="btn" id="auto">Buscar automáticamente en una carpeta…</button></div>
    <div class="list">${Object.entries(S.emulators).map(([id, e]) => `
      <div class="panel" data-emu="${id}">
        <h3>${esc(e.name)}${e.experimental ? '<span class="tag-exp">experimental</span>' : ''}
          <span class="status ${e.ok ? 'ok' : 'missing'}">${e.ok ? 'Listo' : 'Sin configurar'}</span></h3>
        <div class="systems">${esc(bySystems[id].join(' · '))}</div>
        <div class="frow"><label>Programa</label><input class="field" data-k="path" value="${esc(e.path)}" placeholder="Ruta del ejecutable"><button class="btn small" data-pick>Buscar…</button><button class="btn small" data-site>Web oficial ↗</button></div>
        <div class="frow"><label>Argumentos</label><input class="field" data-k="args" value="${esc(e.args)}"><button class="btn small" data-reset title="Volver a los argumentos por defecto">Por defecto</button></div>
        ${id === 'retroarch' ? `<div class="cores">${Object.entries(S.systems).filter(([, s]) => s.core).map(([sid, s]) => `
          <div class="frow"><label>${esc(s.name)}</label><input class="field" data-core="${sid}" value="${esc(S.cores[sid])}"></div>`).join('')}</div>` : ''}
        ${Object.entries(S.systems).filter(([, s]) => s.alt && s.emu === id).map(([sid, s]) => `
          <div class="frow"><label>BIOS</label><span class="biosst ${e.bios ? 'ok' : 'missing'}">${e.bios ? 'Encontrada' : `No encontrada: los juegos de ${esc(s.name)} se abren con ${esc(s.alt.name)}, que no la necesita`}</span></div>
          <div class="frow"><label>${esc(s.name)} con</label><select class="field" data-choice="${sid}">
            <option value="auto" ${s.choice === 'auto' ? 'selected' : ''}>Automático: ${esc(e.name)} si tiene BIOS; si no, ${esc(s.alt.name)}</option>
            <option value="main" ${s.choice === 'main' ? 'selected' : ''}>Siempre ${esc(e.name)}</option>
            <option value="alt" ${s.choice === 'alt' ? 'selected' : ''}>Siempre ${esc(s.alt.name)} (sin BIOS)</option>
          </select></div>`).join('')}
        <div class="needs">${esc(e.needs)}</div>
      </div>`).join('')}</div>
    <p class="legal mw900">En “Argumentos”, <code>{rom}</code> es el juego y <code>{core}</code> el núcleo de RetroArch. Nexo no incluye ni descarga BIOS ni claves de ninguna consola; el firmware de PS3 lo descarga de los servidores oficiales de Sony.</p>`;
  const bind = (sel, fn) => { const b = $(sel); if (b) b.onclick = fn; };
  bind('#su-show', () => showSetup());
  bind('#su-check', () => startSetup({ checkOnly: true }));
  bind('#su-install', () => startSetup({}));
  bind('#su-update', () => startSetup({ force: true }));
  $('#auto').onclick = async () => {
    const r = await nexo.autodetect();
    set(r.state);
    if (r.found) toast(r.found.length ? `Encontrados: ${r.found.join(', ')}` : 'No encontré ningún emulador en esa carpeta.', !r.found.length);
  };
  c.querySelectorAll('.panel[data-emu]').forEach(p => {
    const id = p.dataset.emu;
    p.querySelector('[data-pick]').onclick = async () => set(await nexo.pickEmulator(id));
    p.querySelector('[data-site]').onclick = () => nexo.openSite(id);
    p.querySelector('[data-reset]').onclick = async () => set(await nexo.setEmulator(id, { args: '' }));
    p.querySelectorAll('[data-k]').forEach(i => { i.onchange = async () => set(await nexo.setEmulator(id, { [i.dataset.k]: i.value.trim() })); });
    p.querySelectorAll('[data-choice]').forEach(i => { i.onchange = async () => set(await nexo.setEmuChoice(i.dataset.choice, i.value)); });
    p.querySelectorAll('[data-core]').forEach(i => { i.onchange = async () => set(await nexo.setCore(i.dataset.core, i.value)); });
  });
}

// ---------- carpetas ----------
function renderFolders() {
  grid.list = null;
  $('#view-title').textContent = 'Carpetas de juegos';
  $('#library-tools').classList.add('hidden');
  const c = $('#content');
  c.innerHTML = `
    <p class="intro">Nexo revisa estas carpetas (y sus subcarpetas) para encontrar juegos. Pueden estar en tu ordenador, en una <b>memoria USB</b> o en un <b>disco externo</b>: los juegos se leen directamente desde ahí, sin copiarlos dentro de la app ni modificarlos. Si desconectas la memoria, sus juegos se quedan en gris (con sus horas y favoritos) y vuelven solos al conectarla, aunque cambie de letra.</p>
    <div class="btnrow mb18"><button class="btn primary" id="f-add">Añadir carpeta…</button><button class="btn" id="f-scan" ${S.folders.length ? '' : 'disabled'}>Volver a buscar juegos</button></div>
    <div class="list">${S.folders.length ? S.folders.map((f, i) => `
      <div class="panel folder"><span class="status ${f.online ? 'ok' : 'missing'}">${f.online ? 'Conectada' : 'Desconectada'}</span><div class="p">${esc(f.path)}</div><button class="btn small danger" data-rm="${i}">Quitar</button></div>`).join('') : '<div class="panel muted">Todavía no hay carpetas.</div>'}</div>
    <div class="panel mt22 mw900">
      <h3>Formatos que reconoce</h3>
      <div class="needs lh18">
        <b>PS1:</b> .cue/.bin, .iso, .chd · <b>PS2:</b> .iso, .chd · <b>PSP:</b> .iso, .cso, .pbp<br>
        <b>GameCube / Wii:</b> .iso, .gcm, .rvz, .wia, .gcz, .wbfs · <b>PS3:</b> carpeta con PS3_GAME o USRDIR, .iso<br>
        <b>PS4:</b> carpeta con eboot.bin y sce_sys · <b>Retro:</b> .nes, .sfc, .smc, .n64, .z64, .gb, .gbc, .gba, .md, .gen</div>
    </div>`;
  $('#f-add').onclick = addFolder;
  $('#f-scan').onclick = async () => set(await nexo.rescan());
  c.querySelectorAll('[data-rm]').forEach(b => { b.onclick = async () => set(await nexo.removeFolder(S.folders[+b.dataset.rm].path)); });
}

// ---------- preparación automática: instalación de emuladores (incluidos o descargados) y comprobación ----------
let SU = null;              // estado de la instalación o comprobación
let setupHidden = false;    // el usuario la ha mandado a segundo plano
const ICONS = { pending: '', working: '', ok: '✓', error: '✕', warn: '!' };

function suProgress(st) {
  const items = [...st.steps, ...st.checks];
  const done = items.filter(x => ['ok', 'error', 'warn'].includes(x.status)).length;
  return Math.min(100, Math.round(done / Math.max(1, items.length) * 100));
}

function suItem(x) {
  let bar = '';
  const p = x.progress;
  if (x.status === 'working' && p && p.total) {
    const pct = Math.min(100, Math.round(p.got / p.total * 100));
    bar = `<div class="su-bar"><i data-w="${pct}"></i></div><div class="su-sub">${p.count ? `${p.got} de ${p.total}` : `${fmtSize(p.got)} de ${fmtSize(p.total)}`}</div>`;
  }
  return `<li class="su-item ${x.status}" data-id="${esc(x.id)}"><span class="su-ico">${ICONS[x.status]}</span><div class="su-body"><div class="su-name">${esc(x.name)}</div>${x.detail ? `<div class="su-detail">${esc(x.detail)}</div>` : ''}${bar}</div></li>`;
}

function renderSetup() {
  const box = $('#setup'), pill = $('#setup-pill');
  const st = SU;
  const running = !!st?.running;
  pill.classList.toggle('hidden', !(running && setupHidden));
  if (running) $('#setup-pill-text').textContent = `${st.phase === 'check' ? 'Comprobando' : 'Preparando'}… ${suProgress(st)} %`;
  if (!st || setupHidden) { box.classList.add('hidden'); return; }
  box.classList.remove('hidden');
  const errors = [...st.steps, ...st.checks].filter(x => x.status === 'error').length;
  const pend = [...st.steps, ...st.checks].filter(x => x.status === 'warn').length;
  const [title, intro] = running
    ? st.phase === 'install'
      ? ['Preparando Nexo', 'Instalando los emuladores que vienen dentro de Nexo. No hace falta internet. Solo pasa la primera vez y puedes seguir usando Nexo mientras tanto.']
      : ['Comprobando que todo funciona', 'Nexo abre cada emulador con un pequeño programa de prueba. Puede que veas abrirse alguna ventana un momento.']
    : st.ok && !pend
      ? ['¡Todo listo para jugar!', 'Todos los emuladores están instalados y funcionan. Añade tus juegos y a jugar.']
    : st.ok
      ? ['¡Listo para jugar!', 'Todo lo que viene dentro de Nexo está instalado y funciona. Lo marcado con ! es de otras empresas (Sony, Apple) o no se puede incluir, y necesita internet: Nexo lo instalará solo la próxima vez que lo abras con conexión.']
      : ['Casi listo', st.error ? st.error : `${errors === 1 ? 'Una cosa no ha funcionado' : `${errors} cosas no han funcionado`}. Puedes jugar con el resto y volver a intentarlo cuando quieras (por ejemplo, si se cortó internet).`];
  const pct = suProgress(st);
  const scrolled = $('#setup-card .su-cols')?.scrollTop || 0;  // al redibujar no se pierde dónde estabas
  $('#setup-card').innerHTML = `
    <div class="su-head">
      <div class="su-logo ${running ? 'busy' : st.ok ? 'ok' : 'bad'}">${running ? '◆' : st.ok ? '✓' : '!'}</div>
      <div><h2 id="setup-title">${esc(title)}</h2><p>${esc(intro)}</p></div>
    </div>
    ${running ? `<div class="su-total"><div class="su-bar big"><i data-w="${pct}"></i></div><span>${pct} %</span></div>` : ''}
    <div class="su-cols ${st.steps.length ? '' : 'one'}">
      ${st.steps.length ? `<div><h4>Instalación</h4><ul class="su-list">${st.steps.map(suItem).join('')}</ul></div>` : ''}
      <div><h4>Comprobación</h4><ul class="su-list">${st.checks.length ? st.checks.map(suItem).join('') : '<li class="su-item pending"><span class="su-ico"></span><div class="su-body"><div class="su-name">Cuando termine la instalación</div></div></li>'}</ul></div>
    </div>
    <div class="su-foot">
      ${running ? '<button class="btn" id="su-bg">Seguir en segundo plano</button>'
        : st.ok ? '<button class="btn primary" id="su-close">Empezar a jugar</button>'
          : '<button class="btn" id="su-close">Ir a la biblioteca</button><button class="btn primary" id="su-retry">Reintentar</button>'}
    </div>`;
  box.querySelectorAll('[data-w]').forEach(i => { i.style.width = `${i.dataset.w}%`; });
  const cols = box.querySelector('.su-cols'); cols.scrollTop = scrolled;
  // Sigue a lo que se está haciendo ahora; al terminar, enseña primero lo que haya fallado
  const focus = running ? box.querySelector('.su-item.working') : box.querySelector('.su-item.error');
  const key = focus && (running ? 'w:' : 'e:') + focus.dataset.id;
  if (focus && key !== renderSetup.lastFocus) focus.scrollIntoView({ block: 'nearest' });
  else if (!focus && !running && renderSetup.wasRunning) cols.scrollTop = 0; // terminó sin fallos: vuelve al principio
  renderSetup.lastFocus = key; renderSetup.wasRunning = running;
  const bg = $('#su-bg'); if (bg) bg.onclick = () => { setupHidden = true; renderSetup(); };
  const close = $('#su-close'); if (close) close.onclick = () => { SU = null; renderSetup(); };
  const retry = $('#su-retry'); if (retry) retry.onclick = () => startSetup({});
}

function showSetup() { setupHidden = false; nexo.setupState().then(st => { if (st) { SU = st; renderSetup(); } }); }
async function startSetup(opts) { setupHidden = false; SU = { running: true, phase: opts.checkOnly ? 'check' : 'install', steps: [], checks: [] }; renderSetup(); set(await nexo.runSetup(opts)); }

function onSetupEvent(st) {
  const wasRunning = SU?.running;
  if (st.quiet && !wasRunning && st.running && !SU) setupHidden = true; // completar lo pendiente no abre la pantalla
  SU = st;
  if (!st.running && wasRunning && setupHidden) {
    setupHidden = false; SU = null;
    const pend = [...st.steps, ...st.checks].some(x => x.status === 'warn');
    if (st.quiet) { if (st.ok && !pend) toast('Listo: ya está instalado también lo que necesitaba internet'); }
    else toast(!st.ok ? 'La preparación terminó con problemas. Mira la sección Emuladores.' : pend ? 'Nexo está listo para jugar. Lo que necesita internet se instalará más adelante.' : 'Nexo está listo: todos los emuladores funcionan', !st.ok);
  }
  renderSetup();
}
$('#setup-pill').onclick = () => { setupHidden = false; renderSetup(); };

// ---------- general ----------
function render() {
  if (!S) return;
  renderNav();
  if (view.kind === 'library') renderLibrary();
  else if (view.kind === 'emulators') renderEmulators();
  else renderFolders();
  renderDetail();
}

async function addFolder() { set(await nexo.addFolder()); }

function showMenu(anchor) {
  const m = $('#menu'); const r = anchor.getBoundingClientRect();
  m.classList.remove('hidden');
  m.style.top = `${r.bottom + 6}px`; m.style.left = `${r.right - m.offsetWidth}px`;
}

$('#nav').addEventListener('click', e => {
  const b = e.target.closest('[data-filter]'); if (!b) return;
  view = { kind: 'library', filter: b.dataset.filter }; grid.list = null; $('#content').scrollTop = 0; render();
});
document.querySelectorAll('.sidebar-foot .navbtn').forEach(b => { b.onclick = () => { view = { kind: b.dataset.view }; render(); }; });
$('#content').addEventListener('click', e => {
  const p = e.target.closest('[data-play]'); if (p) { e.stopPropagation(); play(p.dataset.play); return; }
  const c = e.target.closest('.card'); if (c) { select(c.dataset.id); }
});
$('#content').addEventListener('dblclick', e => { const c = e.target.closest('.card'); if (c) play(c.dataset.id); });
let searchTimer;
$('#search').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { $('#content').scrollTop = 0; renderLibrary(); }, 60); });
$('#sort').addEventListener('change', () => { $('#content').scrollTop = 0; renderLibrary(); });
$('#btn-add').addEventListener('click', e => { e.stopPropagation(); showMenu(e.currentTarget); });
document.addEventListener('click', e => { if (!e.target.closest('#menu')) $('#menu').classList.add('hidden'); });
$('#menu').addEventListener('click', async e => {
  const act = e.target.dataset.act; if (!act) return;
  $('#menu').classList.add('hidden');
  if (act === 'folder') return addFolder();
  const r = act === 'file' ? await nexo.addGame() : await nexo.addGameFolder();
  set(r.state);
  if (r.failed?.length) toast(`No reconocí: ${r.failed.join(', ')}`, true);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && SU && !$('#setup').classList.contains('hidden')) { if (SU.running) setupHidden = true; else SU = null; renderSetup(); return; }
  if (e.key === 'Escape' && selected) select(null);
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && view.kind === 'library') { e.preventDefault(); $('#search').focus(); }
});

nexo.on((ch, p) => {
  const bar = $('#scanbar');
  if (ch === 'scan') {
    if (p.status === 'start') { bar.textContent = 'Buscando juegos…'; bar.classList.remove('hidden'); }
    if (p.status === 'progress') bar.textContent = `Buscando juegos… ${p.checked} archivos revisados, ${p.found} juegos encontrados`;
    if (p.status === 'done') { bar.classList.add('hidden'); toast(`${p.found} juegos disponibles${p.offline ? ` · ${p.offline} en memorias desconectadas` : ''}`); }
  }
  if (ch === 'state') set(p);
  if (ch === 'setup') onSetupEvent(p);
  if (ch === 'notice') toast(p);
  if (ch === 'launch-error') { lastError = { id: p.id, message: p.message, emulator: p.emulator }; if (view.kind === 'library') selected = p.id; toast(p.message.split('. ')[0] + '.', true); render(); }
});

nexo.state().then(st => { set(st); if (st.setup?.running) showSetup(); });
