'use strict';
// The three old games this tool knows. All three exes are the same code base as cm0102.exe (X:\cm3\code\...),
// 32-bit PE, image base 0x400000, file offset == RVA, and the .text section has free zero bytes at its end.
//
// An exe is recognised by the CD text inside it (every build of the game has it). The patches that need exact
// addresses (coloured attributes, idle sensitivity) work only for the builds listed here (checked by size and md5).
const crypto = require('crypto');

const games = [
  {
    id: '9899', name: 'Championship Manager 98/99', short: '98/99', exeName: 'cm3.exe',
    cdText: 'Please insert the CM3 CD and click on OK',
    builds: [{
      name: 'v3.04e', md5: 'b7eb3ee710bd4772f9577395707a7202', size: 4415488,
      // coloured attributes: the text colour that is read after sprintf("%d", attribute) on the player screen
      colour: { at: 0x2d5e36, global: 0x844430, cave: 0x377e57 },
      idle: 'idle98.json',
      // extras that Nick+Co's cm3 exe has (work permits off, foreign player limit off)
      workPermits: { off: 0x31246e, old: 0x75, nw: 0xeb },
      foreignLimit: { off: 0x130de5, old: 0x05, nw: 0x01 },
    }],
  },
  {
    id: '9900', name: 'Championship Manager 99/00', short: '99/00', exeName: 'cm9900.exe',
    cdText: 'Please insert the CM99/00 CD and click on OK',
    builds: [{
      name: 'v3.73', md5: '332264448f2ee8b80586b0cd48307df8', size: 5324800,
      // analogous to 98/99 and 00/01 (the same sprintf + text colour code); not in any community exe
      colour: { at: 0x362f7d, global: 0x922bec, cave: 0x42ef56 },
      // the same function as in 98/99 (same bytes around it, found by pattern search); not in any community exe
      foreignLimit: { off: 0x375a35, old: 0x05, nw: 0x01 },
      // + / - and scroll repeat fix (own code, not in a community exe): free bytes at the end of .text and the game's own WaitForSingleObject import
      idle99: { cave: 0x42e500, wfso: 0x82f0dc },
    }],
  },
  {
    id: '0001', name: 'Championship Manager 00/01', short: '00/01', exeName: 'cm0001.exe',
    cdText: 'Please insert the CM00/01 CD and click on OK',
    builds: [{
      name: 'v3.89', md5: '7f44eb2e4c262a0257dd30804d3c70a0', size: 6561792,
      colour: { at: 0x404615, global: 0xa50d3c, cave: 0x4ecf56 },
      idle01: { cave: 0x4ec100, counter: 0xd3b600, cache: 0xd3b604 },
      foreignLimit: { off: 0x14a7f5, old: 0x05, nw: 0x01 },
    }],
  },
];

const md5 = (buf) => crypto.createHash('md5').update(buf).digest('hex');
const asBuffer = (u8) => Buffer.from(u8.buffer, u8.byteOffset, u8.length);

// { game, build } ; build is the known original build (by size) or null for another build of the same game.
function identify(buf) {
  const b = asBuffer(buf);
  const res = require('./resolution').read(b);
  const txt = require('./modernText').read(b);
  // a resolution or Modern Text patch adds a section: the size of the exe before it counts (the resolution patch is put in first)
  const size = res && res.originalSize ? res.originalSize : txt && txt.originalSize ? txt.originalSize : b.length;
  for (const g of games) {
    if (b.indexOf(g.cdText) < 0) continue;
    const build = g.builds.find(x => x.size === size) || null;
    return { game: g, build };
  }
  return null;
}
// the build whose ORIGINAL md5 this is (an untouched exe), or null
function originalBuild(buf) {
  const h = md5(buf);
  for (const g of games) for (const b of g.builds) if (b.md5 === h) return { game: g, build: b };
  return null;
}

module.exports = { games, identify, originalBuild, md5, asBuffer };
