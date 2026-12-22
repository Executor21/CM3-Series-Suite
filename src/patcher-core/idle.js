'use strict';
// Idle sensitivity (the game uses a whole CPU core while it waits, and the + / - buttons of contracts and transfers
// repeat far too fast on a modern PC). Nick+Co's cm3 exe fixes both: the main loop and the clock call Sleep() (found at
// run time with GetModuleHandleA + GetProcAddress, so no new imports are needed).
// The bytes are the difference between the original cm3.exe 3.04e and Nick+Co's cm3_304e_idle_colors_nocd_noworkpermits.exe.
// Known only for that exact build (the original exe, checked by md5).
const fs = require('fs');
const path = require('path');
const data = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'patcher-data', name), 'utf8'));

function plan(buf, build) {
  if (build && build.idle99) return require('./idle99').plan(buf, build.idle99);
  if (build && build.idle01) return require('./idle01').plan(buf, build.idle01);
  if (!build || !build.idle) return { edits: [], error: 'Idle Sensitivity is only known for the original cm3.exe 3.04e (98/99).' };
  const list = data(build.idle).map(e => ({ off: e.off, old: Buffer.from(e.old, 'hex'), nw: Buffer.from(e.new, 'hex'), label: 'idle sensitivity' }));
  return { edits: list };
}

module.exports = { plan };
