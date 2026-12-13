// Programas de prueba diminutos, uno por consola, para comprobar que cada emulador arranca.
// Los genera Nexo (no son juegos de nadie): cada uno es solo un bucle infinito con la cabecera mínima
// que necesita su consola para que el emulador lo acepte.
const fs = require('fs');
const path = require('path');

function nes() {
  const prg = Buffer.alloc(16384, 0xEA);              // NOP
  prg.set([0x4C, 0x00, 0x80], 0);                      // JMP $8000
  prg.set([0x00, 0x80, 0x00, 0x80, 0x00, 0x80], 0x3FFA); // vectores NMI/RESET/IRQ
  return Buffer.concat([Buffer.from([0x4E, 0x45, 0x53, 0x1A, 1, 1]), Buffer.alloc(10), prg, Buffer.alloc(8192)]);
}

function snes() {
  const s = Buffer.alloc(0x20000);
  s.set([0x80, 0xFE], 0);                              // BRA -2
  s.write('NEXO PRUEBA'.padEnd(21), 0x7FC0, 'latin1');
  s[0x7FD5] = 0x20; s[0x7FD7] = 0x07; s[0x7FD9] = 1; s[0x7FDA] = 0x33;
  s.writeUInt16LE(0x8000, 0x7FFC); s.writeUInt16LE(0x8000, 0x7FEA);
  for (let k = 0; k < 2; k++) {
    let c = 0; for (const b of s) c = (c + b) & 0xFFFF;
    s.writeUInt16LE(c ^ 0xFFFF, 0x7FDC); s.writeUInt16LE(c, 0x7FDE);
  }
  return s;
}

function gb() {
  const g = Buffer.alloc(0x8000);
  g.set([0x00, 0xC3, 0x50, 0x01], 0x100);              // nop; jp $150
  g.write('NEXOPRUEBA', 0x134, 'latin1');
  g.set([0x18, 0xFE], 0x150);                          // jr -2
  let x = 0; for (let i = 0x134; i < 0x14D; i++) x = (x - g[i] - 1) & 0xFF;
  g[0x14D] = x;
  return g;
}

function gba() {
  const a = Buffer.alloc(0x40000);
  a.writeUInt32LE(0xEA00002E, 0);                      // b 0xC0
  a.write('NEXOPRUEBA', 0xA0, 'latin1'); a[0xB2] = 0x96;
  a.writeUInt32LE(0xEAFFFFFE, 0xC0);                   // b .
  let c = 0; for (let i = 0xA0; i < 0xBD; i++) c = (c - a[i]) & 0xFF;
  a[0xBD] = (c - 0x19) & 0xFF;
  return a;
}

function md() {
  const m = Buffer.alloc(0x20000);
  m.writeUInt32BE(0x00FFFE00, 0); m.writeUInt32BE(0x200, 4);
  m.write('SEGA MEGA DRIVE ', 0x100, 'latin1');
  m.writeUInt32BE(0, 0x1A0); m.writeUInt32BE(0x1FFFF, 0x1A4);
  m.set([0x60, 0xFE], 0x200);                          // bra.s .
  return m;
}

function n64() {
  const n = Buffer.alloc(0x101000);
  n.set([0x80, 0x37, 0x12, 0x40], 0); n.writeUInt32BE(0x80000400, 8);
  n.write('NEXO PRUEBA'.padEnd(20), 0x20, 'latin1');
  n.writeUInt32BE(0x1000FFFF, 0x40);                   // arranque propio: b . ; nop
  n.writeUInt32BE(0x1000FFFF, 0x1000);
  return n;
}

function ps1() {                                         // PS-X EXE
  const h = Buffer.alloc(0x800);
  h.write('PS-X EXE', 0, 'latin1');
  h.writeUInt32LE(0x80010000, 0x10); h.writeUInt32LE(0x80010000, 0x18); h.writeUInt32LE(0x800, 0x1C);
  h.writeUInt32LE(0x801FFF00, 0x30); h.write('Sony Compute', 0x4C, 'latin1'); // marca de región, como los EXE reales
  const code = Buffer.alloc(0x800); code.writeUInt32LE(0x08004000, 0); // j 0x80010000
  return Buffer.concat([h, code]);
}

function ps2() {                                         // ELF MIPS de 32 bits
  const eh = Buffer.alloc(52), ph = Buffer.alloc(32);
  Buffer.from([0x7F, 0x45, 0x4C, 0x46, 1, 1, 1]).copy(eh, 0);
  eh.writeUInt16LE(2, 16); eh.writeUInt16LE(8, 18); eh.writeUInt32LE(1, 20); eh.writeUInt32LE(0x00100000, 24);
  eh.writeUInt32LE(52, 28); eh.writeUInt32LE(0x20924001, 36); eh.writeUInt16LE(52, 40); eh.writeUInt16LE(32, 42); eh.writeUInt16LE(1, 44);
  const code = Buffer.alloc(8); code.writeUInt32LE(0x08040000, 0); // j 0x00100000
  [1, 0x1000, 0x00100000, 0x00100000, code.length, code.length, 7, 0x1000].forEach((v, i) => ph.writeUInt32LE(v, i * 4));
  return Buffer.concat([eh, ph, Buffer.alloc(0x1000 - 84), code]);
}

function gc() {                                          // DOL de GameCube
  const h = Buffer.alloc(0x100);
  h.writeUInt32BE(0x100, 0x00); h.writeUInt32BE(0x80003100, 0x48); h.writeUInt32BE(0x20, 0x90); h.writeUInt32BE(0x80003100, 0xE0);
  const code = Buffer.alloc(0x20); for (let i = 0; i < 8; i++) code.writeUInt32BE(0x48000000, i * 4); // b .
  return Buffer.concat([h, code]);
}

const FILES = { nes: ['prueba.nes', nes], snes: ['prueba.sfc', snes], gb: ['prueba.gb', gb], gba: ['prueba.gba', gba], md: ['prueba.md', md], n64: ['prueba.z64', n64], ps1: ['prueba-ps1.exe', ps1], ps2: ['prueba-ps2.elf', ps2], gc: ['prueba-gc.dol', gc] };

// Escribe los programas de prueba en dir y devuelve { consola: ruta }
function writeTestContent(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const out = {};
  for (const [sys, [name, make]] of Object.entries(FILES)) { out[sys] = path.join(dir, name); fs.writeFileSync(out[sys], make()); }
  return out;
}

module.exports = { writeTestContent };
