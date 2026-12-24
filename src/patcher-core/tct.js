'use strict';
// Tactic files (.tct). The layout is identical for the versions 0x98EC5C and 0x98EC5E up to the end of the pitch
// coordinates; only the tail differs (found by comparing a 99/00 file with a 01/02 file and by reading the game loaders):
//   team flags  u32
//   11 players  4 bytes each (version 5E: 8 bytes each; the 2nd dword is a per-player value, 10 is the default the game
//               fills in itself when it loads an older file: cm0001.exe 0x1841b9)
//   11 bytes    (roles)
//   4 bytes     f2 ff ff f2 (end marker; cm3.exe does not write it, so a tactic saved by 98/99 is 4 bytes shorter: 1428)
// 98/99 and 99/00 read versions up to 0x98EC5C only, 00/01 and 01/02 up to 0x98EC5E.
const V5C = 0x98EC5C, V5E = 0x98EC5E;
const SIZE = { [V5C]: 1432, [V5E]: 1476 };

const END = Buffer.from([0xf2, 0xff, 0xff, 0xf2]);

function version(buf) { return buf.length >= 4 ? buf.readUInt32LE(0) : 0; }

// target: '9899' | '9900' -> version 5C ; '0001' | '0102' -> version 5E
function convert(buf, target) {
  const v = version(buf);
  const short = v === V5C && buf.length === SIZE[V5C] - 4;   // saved by 98/99
  if (short && target !== '9899') buf = Buffer.concat([buf, END]);
  if (short && target === '9899') return { buf: Buffer.from(buf), same: true, from: v, to: v };
  if (!SIZE[v] || buf.length !== SIZE[v]) return { error: 'badFile' };
  const want = (target === '0001' || target === '0102') ? V5E : V5C;
  if (v === want) return { buf: Buffer.from(buf), same: !short, from: v, to: want };
  const tail = buf.length - (4 + (v === V5E ? 88 : 44) + 11 + 4);
  const team = buf.subarray(tail, tail + 4), pl = buf.subarray(tail + 4, tail + 4 + (v === V5E ? 88 : 44));
  const roles = buf.subarray(buf.length - 15, buf.length - 4), end = buf.subarray(buf.length - 4);
  if (!end.equals(END)) return { error: 'badFile' };
  const parts = [];
  for (let i = 0; i < 11; i++) {
    if (want === V5C) parts.push(pl.subarray(i * 8, i * 8 + 4));
    else { parts.push(pl.subarray(i * 4, i * 4 + 4)); const d = Buffer.alloc(4); d.writeUInt32LE(10); parts.push(d); }
  }
  const out = Buffer.concat([buf.subarray(0, tail), team, ...parts, roles, end]);
  out.writeUInt32LE(want, 0);
  return { buf: out, same: false, from: v, to: want };
}

module.exports = { convert, version, V5C, V5E };
