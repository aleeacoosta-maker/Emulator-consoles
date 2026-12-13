const { scanFolders } = require('../src/library');
(async () => {
  const runs = [];
  for (let i = 0; i < 3; i++) { const t = performance.now(); const g = await scanFolders([process.argv[2]]); runs.push([performance.now() - t, g.length]); }
  const c = {}; const g = await scanFolders([process.argv[2]]); for (const x of g) c[x.system] = (c[x.system] || 0) + 1;
  console.log(JSON.stringify(c));
  console.log(runs.map(([t, n]) => `${n} juegos en ${t.toFixed(0)} ms`).join('\n'));
})();
