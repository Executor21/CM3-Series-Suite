'use strict';
// Version 1.5 had "Sharper Text", which changed the game's 7 font files (the originals were kept as <name>.orig). It looked worse than the
// plain stretched picture, so 1.6 does not offer it any more; this only puts the originals back for a game folder that still has them.
const fs = require('fs');
const path = require('path');

const FILES = ['arial_14.fnt', 'arial_16.fnt', 'arial_18.fnt', 'arial_narrow_10.fnt', 'arial_narrow_11.fnt', 'trade_cond_24_bold.fnt', 'trade_cond_28_bold.fnt'];
const dirOf = (exe) => path.join(path.dirname(exe), 'Data');

/** { sharpened } : true when originals (.orig) of the fonts are next to the changed files */
function status(exe) {
  const dir = dirOf(exe);
  return { sharpened: FILES.some((f) => fs.existsSync(path.join(dir, f + '.orig'))) };
}

function restore(exe) {
  const dir = dirOf(exe);
  for (const f of FILES) {
    const p = path.join(dir, f), b = p + '.orig';
    if (!fs.existsSync(b)) continue;
    try { fs.chmodSync(p, 0o666); } catch (e) { /* ignore */ }
    fs.copyFileSync(b, p); fs.unlinkSync(b);
  }
}
module.exports = { FILES, status, restore };
