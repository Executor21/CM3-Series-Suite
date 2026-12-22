'use strict';
// Coloured attributes (the way CM0102Patcher and Nick+Co's cm3/cm0001 exes do it): after the game has printed an
// attribute value with sprintf("%d", value) it reads the text colour from a global (`mov cx,[colour]`). That
// instruction becomes a `call` to a small stub which returns a colour from a table of 20 RGB565 colours, indexed by
// the value that was printed (it sits on the stack: [esp+16] inside the stub). The stub and the table go into the
// free zero bytes at the end of the .text section.
const E = (off, old, nw, label) => ({ off, old: Buffer.from(old), nw: Buffer.from(nw), label });

// value 1 .. 20: pale -> yellow -> orange -> red (the table of CM0102Patcher)
const CLASSIC = [0xc614, 0xc610, 0xc60f, 0xc60e, 0xc58c, 0xe70b, 0xf788, 0xffc4, 0xffc0, 0xffe0,
  0xffe0, 0xfee0, 0xfe80, 0xfde0, 0xfd80, 0xf480, 0xf380, 0xf2c0, 0xf1c2, 0xf162];

const BASE = 0x400000;
const STUB = 16; // bytes before the table: stub (15) + nop

function plan(buf, build) {
  const c = build && build.colour;
  if (!c) return { edits: [], error: 'The addresses of the attribute screen are not known for this build of the exe.' };
  const site = Buffer.from([0x66, 0x8b, 0x0d, 0, 0, 0, 0]); site.writeUInt32LE(c.global, 3);
  const cur = buf.subarray(c.at, c.at + 7);
  const stubVa = c.cave + BASE;
  const stub = Buffer.alloc(STUB + 40);
  Buffer.from([0x52, 0x8b, 0x54, 0x24, 0x10, 0x66, 0x8b, 0x0c, 0x55]).copy(stub, 0);
  stub.writeUInt32LE(stubVa + 14, 9);            // [edx*2 + address of the byte before the table]
  Buffer.from([0x5a, 0xc3, 0x90]).copy(stub, 13); // pop edx ; ret ; nop
  CLASSIC.forEach((w, i) => stub.writeUInt16LE(w, STUB + i * 2));
  const edits = [];
  // the call goes to the stub: e8 rel32 + 2 nops
  const rel = c.cave - (c.at + 5);
  const call = Buffer.from([0xe8, 0, 0, 0, 0, 0x90, 0x90]); call.writeInt32LE(rel, 1);
  if (!cur.equals(site) && !cur.equals(call)) return { edits: [], error: 'The code at the attribute screen is not the expected one.' };
  edits.push(E(c.at, cur, call, 'attribute colour: call the colour stub'));
  edits.push(E(c.cave, buf.subarray(c.cave, c.cave + stub.length), stub, 'attribute colour: stub and table'));
  return { edits, original: site, caveLen: stub.length };
}

module.exports = { plan, CLASSIC };
