'use strict';
// Close With The X Button. In the window procedure of the game, WM_CLOSE (the X at the top right, Alt+F4) shows the text
//   "Please use the 'Exit Game' option on the menubar"
// and does nothing else (the message is pushed by `68 <address of the text>`; the window procedure then returns 0).
// The patch turns the start of that code into `push 0 ; call [ExitProcess]`: the X closes the game at once, the same way
// the process ends when you close it in the Task Manager (Windows frees the screen mode and the memory). Exit Game from
// the menu is unchanged and still asks about saving the game, so use it when there is something to keep.
const TEXT = "Please use the 'Exit Game' option on the menubar";

function pe(buf) {
  const e = buf.readUInt32LE(0x3c), n = buf.readUInt16LE(e + 6), opt = buf.readUInt16LE(e + 20), base = buf.readUInt32LE(e + 24 + 28);
  const secs = [];
  for (let i = 0; i < n; i++) { const o = e + 24 + opt + i * 40; secs.push({ va: buf.readUInt32LE(o + 12), vs: buf.readUInt32LE(o + 8), ro: buf.readUInt32LE(o + 20), rs: buf.readUInt32LE(o + 16) }); }
  const toOff = (va) => { const r = va - base; for (const s of secs) if (r >= s.va && r < s.va + Math.max(s.vs, s.rs)) return s.ro + r - s.va; return -1; };
  const toVa = (off) => { for (const s of secs) if (off >= s.ro && off < s.ro + s.rs) return base + s.va + off - s.ro; return -1; };
  return { base, secs, toOff, toVa, impRva: buf.readUInt32LE(e + 24 + 96 + 8) };
}
// the address (VA) of the import table slot of a function of kernel32
function importSlot(buf, p, name) {
  let o = p.toOff(p.base + p.impRva);
  if (o < 0) return -1;
  for (;; o += 20) {
    const ol = buf.readUInt32LE(o), nm = buf.readUInt32LE(o + 12), ft = buf.readUInt32LE(o + 16);
    if (!nm) return -1;
    const t = ol || ft;
    for (let i = 0; ; i++) {
      const v = buf.readUInt32LE(p.toOff(p.base + t) + 4 * i);
      if (!v) break;
      if (v & 0x80000000) continue;
      const q = p.toOff(p.base + v) + 2;
      if (buf.toString('latin1', q, q + name.length + 1) === name + '\0') return p.base + ft + 4 * i;
    }
  }
}

function plan(buf) {
  const p = pe(buf), at = buf.indexOf(TEXT + '\0');
  if (at < 0) return { edits: [], error: 'The "Please use the Exit Game option" message was not found in this exe.' };
  const slot = importSlot(buf, p, 'ExitProcess');
  if (slot < 0) return { edits: [], error: 'ExitProcess was not found in the imports of this exe.' };
  const push = Buffer.alloc(5); push[0] = 0x68; push.writeUInt32LE(p.toVa(at), 1);
  const nw = Buffer.from([0x6a, 0x00, 0xff, 0x15, 0, 0, 0, 0]); nw.writeUInt32LE(slot, 4);
  const hits = []; let i = -1;
  while ((i = buf.indexOf(push, i + 1)) >= 0) hits.push(i);
  if (hits.length) {
    if (hits.length !== 1) return { edits: [], error: 'The code of the X button was found ' + hits.length + ' times.' };
    // the window procedure returns 0 right after this message: the call that shows it is `51 e8` (push ecx, call)
    if (buf[hits[0] + 5] !== 0x51 || buf[hits[0] + 6] !== 0xe8) return { edits: [], error: 'The code of the X button is not the expected one.' };
    return { edits: [{ off: hits[0], old: Buffer.from(buf.subarray(hits[0], hits[0] + 8)), nw, label: 'close with the X button' }] };
  }
  // already patched: the bytes are where the push was
  const j = buf.indexOf(Buffer.concat([Buffer.from([0x6a, 0x00, 0xff, 0x15]), nw.subarray(4)]));
  if (j >= 0) return { edits: [{ off: j, old: Buffer.from(buf.subarray(j, j + 8)), nw, label: 'close with the X button' }] };
  return { edits: [], error: 'The code of the X button was not found.' };
}
module.exports = { plan, pe, importSlot, TEXT };
