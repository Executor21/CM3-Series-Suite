'use strict';
// Game speed: the game's clock divides the elapsed time by a constant (`push 0x2710` = 10000 = normal speed) just
// before the call to the 64-bit divide. A smaller number = a faster game. The same bytes in all three games:
//   03 c1 | 57 | 13 d7 | 68 <imm32> | 52 | 50 | e8 <rel32>
const SPEEDS = [
  { id: 'half', label: 'x0.5', value: 20000 },
  { id: 'normal', label: 'Normal', value: 10000 },
  { id: 'x2', label: 'x2', value: 5000 },
  { id: 'x4', label: 'x4', value: 2500 },
  { id: 'x8', label: 'x8', value: 1250 },
  { id: 'x20', label: 'x20', value: 500 },
  { id: 'x200', label: 'x200', value: 50 },
  { id: 'max', label: 'Maximum', value: 1 },
];

function find(buf) {
  const re = /\x03\xc1\x57\x13\xd7\x68[\s\S]{4}\x52\x50\xe8/g;
  const txt = buf.toString('latin1');
  const hits = [];
  let m;
  while ((m = re.exec(txt)) !== null) hits.push(m.index);
  return hits.length === 1 ? hits[0] : -1;
}

// the current value (number) or null
function read(buf) {
  const p = find(buf);
  return p < 0 ? null : buf.readUInt32LE(p + 6);
}

function plan(buf, value) {
  const p = find(buf);
  if (p < 0) return { edits: [], error: 'The speed code was not found in this exe.' };
  const nw = Buffer.alloc(4); nw.writeUInt32LE(value);
  return { edits: [{ off: p + 6, old: buf.subarray(p + 6, p + 10), nw, label: 'game speed ' + value }], offset: p + 6 };
}

module.exports = { SPEEDS, read, plan, find };
