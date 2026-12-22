'use strict';
// + and - buttons / scroll arrows that repeat far too fast (CM 99/00 only; 98/99 and 00/01 get the same from their Idle Sensitivity
// patch, which is taken from the community exes). Own code: the game's message pump (the loop that calls PeekMessage) ends with a call
// that is replaced by a small cave: while the left mouse button is held it first waits a few milliseconds, then the call goes on as
// before. The wait is WaitForSingleObject(-1, ms), -1 is the pseudo handle of the own process, so it ends only when the time is up
// (the game imports WaitForSingleObject already, so nothing new has to be imported).
const DELAY = 60;

function plan(buf, cfg) {
  const txt = buf.toString('latin1');
  const pump = /\x75\xce[\xe8\xe9][\s\S]{4}\x5f\x5e\x5d\xa3[\s\S]{4}\x5b\x81\xc4\x1c\x02\x00\x00\xc3/g;
  const up = /\x5f\xc7\x05([\s\S]{4})\x00\x00\x00\x00\x33\xc0\x5e\x81\xc4\x3c\x01\x00\x00\xc2\x10\x00/g;
  const a = [...txt.matchAll(pump)], b = [...txt.matchAll(up)];
  if (a.length !== 1 || b.length < 1) return { edits: [], error: 'The message loop of the game was not found.' };
  const site = a[0].index + 2;                     // the e8 of the call
  let callTarget = 0x400000 + site + 5 + buf.readInt32LE(site + 1);
  // a jump that is already ours (the patch is in): the game's own function is called from inside the cave (the e8 at +19)
  if (buf[site] === 0xe9) {
    const c = 0x400000 + site + 5 + buf.readInt32LE(site + 1) - 0x400000;
    if (buf[c + 19] !== 0xe8) return { edits: [], error: 'The message loop of the game has been changed by something else.' };
    callTarget = 0x400000 + c + 19 + 5 + buf.readInt32LE(c + 20);
  }
  const g = buf.readUInt32LE(b[0].index + 3);      // the left button is down: 1
  const cave = cfg.cave, caveVA = 0x400000 + cave;
  const code = Buffer.alloc(7 + 2 + 2 + 2 + 6 + 5 + 5);
  let o = 0;
  code[o++] = 0x83; code[o++] = 0x3d; code.writeUInt32LE(g, o); o += 4; code[o++] = 0x00;       // cmp dword [g],0
  code[o++] = 0x74; code[o++] = 0x0a;                                                            // je skip
  code[o++] = 0x6a; code[o++] = DELAY;                                                           // push ms
  code[o++] = 0x6a; code[o++] = 0xff;                                                            // push -1
  code[o++] = 0xff; code[o++] = 0x15; code.writeUInt32LE(cfg.wfso, o); o += 4;                   // call [WaitForSingleObject]
  code[o++] = 0xe8; code.writeInt32LE(callTarget - (caveVA + o + 4), o); o += 4;                 // call the game's own function
  code[o++] = 0xe9; code.writeInt32LE(0x400000 + site + 5 - (caveVA + o + 4), o); o += 4;        // jmp back
  const orig = Buffer.alloc(5); orig[0] = 0xe8; orig.writeInt32LE(callTarget - (0x400000 + site + 5), 1);
  const jmp = Buffer.alloc(5); jmp[0] = 0xe9; jmp.writeInt32LE(caveVA - (0x400000 + site + 5), 1);
  return {
    edits: [
      { off: cave, old: Buffer.alloc(code.length), nw: code, label: 'button repeat fix (cave)' },
      { off: site, old: orig, nw: jmp, label: 'button repeat fix (hook)' },
    ],
  };
}
module.exports = { plan, DELAY };
